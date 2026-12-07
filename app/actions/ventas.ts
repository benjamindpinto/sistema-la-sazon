'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRol, verifySession } from '@/lib/dal'
import { firmaLinea, guardarTicket, leerTicket, resolverTicket, type LineaTicket } from '@/lib/ticket-caja'
import { mensajeError, q, tx } from '@/lib/db'
import { CANALES, ESTADOS_VENTA, MEDIOS_PAGO, MODALIDADES, TAMANOS, precioDe, type Tamano } from '@/lib/catalogo'
import { ErrorLinea, insertarLineas, resolverLineas, type LineaResuelta, type ModEntrada } from '@/lib/lineas-pedido'
import { normalizarTelefono, telefonoValido } from '@/lib/telefono'
import { getConfigLocal } from '@/lib/datos/config-local'

export interface ItemVenta {
  producto_id: string
  tamano: Tamano
  cantidad: number
  /** Lo que se sacó o agregó. El precio de los agregados lo pone el servidor. */
  mods?: ModEntrada[]
  /** Promos: armado de cada unidad que incluye */
  componentes?: { mods?: ModEntrada[] }[]
}

export interface DatosVenta {
  cliente: { telefono: string; nombre: string | null; direccion: string | null } | null
  canal: string
  modalidad: string
  medio_pago: string
  estado: string
  direccion_entrega: string | null
  notas: string | null
  mesa: number | null
  items: ItemVenta[]
  cupon_id: string | null
}

export interface CuponGanado {
  codigo: string
  tipo: string
  valor: number | null
  producto_nombre: string | null
  producto_categoria: string | null
  tamano: string | null
  vence_en: string | null
  cliente_nombre: string | null
  cliente_telefono: string
  compras: number
}

export interface AlertaStock {
  nombre: string
  stock_actual: number
  stock_minimo: number
  unidad: string
}

export type ResultadoVenta =
  | { ok: true; numero: number; total: number; cuponGanado: CuponGanado | null; alertas: AlertaStock[] }
  | { ok?: false; error: string }

export async function crearVenta(d: DatosVenta): Promise<ResultadoVenta> {
  await requireRol('dueno', 'cajero')

  if (!d.items.length) return { error: 'Agregá al menos un producto.' }
  if (!(d.canal in CANALES) || !(d.modalidad in MODALIDADES) || !(d.medio_pago in MEDIOS_PAGO)) {
    return { error: 'Revisá canal, modalidad y medio de pago.' }
  }
  if (!ESTADOS_VENTA.includes(d.estado as (typeof ESTADOS_VENTA)[number]) || d.estado === 'cancelado') {
    return { error: 'Estado de venta inválido.' }
  }
  for (const it of d.items) {
    if (!TAMANOS.includes(it.tamano) || !Number.isInteger(it.cantidad) || it.cantidad < 1 || it.cantidad > 99) {
      return { error: 'Hay un producto con cantidad o tamaño inválido.' }
    }
  }
  const telRaw = d.cliente?.telefono.trim() ?? ''
  if (telRaw && !telefonoValido(telRaw)) return { error: 'El WhatsApp tiene que tener código de área (ej. 381 512 3456).' }
  const telefono = telRaw ? normalizarTelefono(telRaw) ?? '' : ''
  if (d.cupon_id && !telefono) return { error: 'Para usar un cupón tiene que haber un cliente cargado.' }
  if (d.modalidad === 'delivery' && !d.direccion_entrega?.trim()) return { error: 'Falta la dirección de entrega.' }
  if (d.modalidad === 'salon' && !(d.mesa && d.mesa >= 1 && d.mesa <= (await getConfigLocal()).mesas)) return { error: 'Elegí la mesa.' }

  try {
    return await tx(async c => {
      // 1. Cliente (opcional): se crea o se actualiza por su WhatsApp
      let clienteId: string | null = null
      if (telefono) {
        const cli = await c.query(
          `insert into clientes (telefono, nombre, direccion_default)
           values ($1, nullif($2, ''), nullif($3, ''))
           on conflict (telefono) do update set
             nombre = coalesce(nullif(excluded.nombre, ''), clientes.nombre),
             direccion_default = coalesce(nullif(excluded.direccion_default, ''), clientes.direccion_default)
           returning id`,
          [telefono, d.cliente?.nombre?.trim() ?? '', d.modalidad === 'delivery' ? (d.direccion_entrega ?? '').trim() : '']
        )
        clienteId = cli.rows[0].id
      }

      // 2. Precios y armado (siempre los del servidor, nunca los del navegador)
      const lineas: LineaResuelta[] = await resolverLineas(c, d.items, { soloActivos: false, cobrarSiempre: false })
      const subtotalProductos = lineas.reduce((acc, l) => acc + l.precio * l.cantidad, 0)

      // 3. Cupón
      let descuento = 0
      if (d.cupon_id) {
        const cup = await c.query(
          `select cu.*, p.precio_simple, p.precio_doble, p.precio_triple
             from cupones cu left join productos p on p.id = cu.producto_id
            where cu.id = $1 for update of cu`,
          [d.cupon_id]
        )
        const cupon = cup.rows[0]
        if (!cupon || cupon.cliente_id !== clienteId) throw new ErrorVisible('El cupón no es de este cliente.')
        if (cupon.estado !== 'disponible') throw new ErrorVisible('El cupón ya fue usado o anulado.')
        if (cupon.vence_en && new Date(cupon.vence_en).getTime() < Date.now()) throw new ErrorVisible('El cupón está vencido.')

        if (cupon.tipo === 'producto') {
          const precio = precioDe(cupon, cupon.tamano ?? 'simple')
          if (!cupon.producto_id || precio == null) throw new ErrorVisible('El producto del cupón ya no está en el menú.')
          lineas.push({
            producto_id: cupon.producto_id, nombre: 'Premio', categoria: '', tamano: cupon.tamano ?? 'simple',
            cantidad: 1, precio, regalo: true, mods: [], detalle: '',
          })
          descuento = precio
        } else if (cupon.tipo === 'porcentaje') {
          descuento = Math.round(subtotalProductos * Number(cupon.valor ?? 0) / 100)
        } else {
          descuento = Math.min(Number(cupon.valor ?? 0), subtotalProductos)
        }
      }
      const subtotal = lineas.reduce((acc, l) => acc + l.precio * l.cantidad, 0)
      const total = Math.max(0, subtotal - descuento)

      // 4. Venta + ítems
      const mods = lineas.filter(l => l.detalle).map(l => `${l.nombre}: ${l.detalle}`).join(' · ')
      const notas = [d.notas?.trim(), mods].filter(Boolean).join(' · ')
      const ped = await c.query(
        `insert into pedidos (cliente_id, canal, modalidad, estado, direccion_entrega, medio_pago, subtotal, descuento, total, cupon_id, notas, mesa)
         values ($1, $2, $3, $4, nullif($5, ''), $6, $7, $8, $9, $10, nullif($11, ''), $12)
         returning id, numero`,
        [clienteId, d.canal, d.modalidad, d.estado, d.modalidad === 'delivery' ? d.direccion_entrega?.trim() ?? '' : '',
         d.medio_pago, subtotal, descuento, total, d.cupon_id, notas, d.modalidad === 'salon' ? d.mesa : null]
      )
      const pedidoId: string = ped.rows[0].id
      await insertarLineas(c, pedidoId, lineas)
      if (d.cupon_id) {
        await c.query(`update cupones set estado = 'usado', usado_en = now(), pedido_uso_id = $2 where id = $1`, [d.cupon_id, pedidoId])
      }

      // 5. Costo, stock y fidelización (en la base, dentro de la misma transacción)
      const proc = await c.query('select procesar_pedido($1) as cupon_id', [pedidoId])
      const cuponGanadoId: string | null = proc.rows[0].cupon_id

      let cuponGanado: CuponGanado | null = null
      if (cuponGanadoId) {
        const g = await c.query(
          `select cu.codigo, cu.tipo, cu.valor, cu.tamano, cu.vence_en,
                  p.nombre as producto_nombre, p.categoria as producto_categoria,
                  cl.nombre as cliente_nombre, cl.telefono as cliente_telefono,
                  (select compras_necesarias from fidelidad_config where id = 1) as compras
             from cupones cu
             join clientes cl on cl.id = cu.cliente_id
             left join productos p on p.id = cu.producto_id
            where cu.id = $1`,
          [cuponGanadoId]
        )
        cuponGanado = g.rows[0] as CuponGanado
      }

      const alertas = await c.query(
        `select nombre, stock_actual, stock_minimo, unidad
           from insumos
          where id in (select insumo_id from movimientos_stock where pedido_id = $1)
            and stock_actual <= stock_minimo
          order by stock_actual / nullif(stock_minimo, 0)`,
        [pedidoId]
      )

      return { ok: true as const, numero: ped.rows[0].numero as number, total, cuponGanado, alertas: alertas.rows as AlertaStock[] }
    })
  } catch (err) {
    if (err instanceof ErrorVisible || err instanceof ErrorLinea) return { error: err.message }
    return { error: mensajeError(err, 'No se pudo registrar la venta. Probá de nuevo.') }
  } finally {
    revalidatePath('/', 'layout')
  }
}

export async function cambiarEstadoVenta(id: string, nuevoEstado: string): Promise<{ ok?: true; error?: string; aviso?: string }> {
  const { rol } = await verifySession()
  if (!ESTADOS_VENTA.includes(nuevoEstado as (typeof ESTADOS_VENTA)[number])) return { error: 'Estado inválido.' }
  // Cocina sólo avanza pedidos (empezar / listo); cancelar o volver atrás es de caja
  if (rol === 'cocina' && !['en_preparacion', 'en_camino', 'entregado'].includes(nuevoEstado)) {
    return { error: 'Desde cocina sólo se puede empezar o marcar listo.' }
  }

  try {
    const aviso = await tx(async c => {
      const r = await c.query('select estado, cupon_id from pedidos where id = $1 for update', [id])
      const pedido = r.rows[0]
      if (!pedido) throw new ErrorVisible('La venta no existe.')
      const anterior: string = pedido.estado
      if (anterior === nuevoEstado) return undefined

      await c.query('update pedidos set estado = $2 where id = $1', [id, nuevoEstado])
      let mensaje: string | undefined

      if (nuevoEstado === 'cancelado') {
        // El cupón que se usó en esta venta vuelve a quedar disponible
        if (pedido.cupon_id) {
          await c.query(
            `update cupones set estado = 'disponible', usado_en = null, pedido_uso_id = null
              where id = $1 and pedido_uso_id = $2`,
            [pedido.cupon_id, id]
          )
        }
        // El premio que generó esta venta se anula si todavía no se usó
        const anulados = await c.query(
          `update cupones set estado = 'anulado', nota = coalesce(nota || ' · ', '') || 'Anulado: se canceló la venta que lo generó'
            where pedido_origen_id = $1 and estado = 'disponible' returning codigo`,
          [id]
        )
        if (anulados.rowCount) mensaje = `Se anuló el cupón ${anulados.rows[0].codigo} que había ganado con esta venta.`
      } else if (anterior === 'cancelado' && pedido.cupon_id) {
        await c.query(
          `update cupones set estado = 'usado', usado_en = now(), pedido_uso_id = $2
            where id = $1 and estado = 'disponible'`,
          [pedido.cupon_id, id]
        )
      }

      // Devuelve o vuelve a descontar el stock y reevalúa el premio
      const proc = await c.query('select procesar_pedido($1) as cupon_id', [id])
      if (proc.rows[0].cupon_id) {
        const g = await c.query(
          `select cu.codigo, cl.nombre from cupones cu join clientes cl on cl.id = cu.cliente_id where cu.id = $1`,
          [proc.rows[0].cupon_id]
        )
        const quien = g.rows[0]?.nombre?.split(' ')[0] ?? 'El cliente'
        mensaje = `${quien} completó el ciclo y ganó el cupón ${g.rows[0]?.codigo}. Avisale desde Fidelización.`
      }
      return mensaje
    })
    revalidatePath('/', 'layout')
    return { ok: true, aviso }
  } catch (err) {
    if (err instanceof ErrorVisible) return { error: err.message }
    return { error: mensajeError(err, 'No se pudo cambiar el estado.') }
  }
}

export interface ClienteCaja {
  id: string
  telefono: string
  nombre: string | null
  direccion_default: string | null
  compras_en_ciclo: number
  compras_necesarias: number
  programa_activo: boolean
  total_compras: number
  cupones: {
    id: string
    codigo: string
    tipo: string
    valor: number | null
    tamano: string | null
    vence_en: string | null
    producto_id: string | null
    producto_nombre: string | null
    producto_categoria: string | null
  }[]
}

const SELECT_CLIENTE_CAJA = `
  select cl.id, cl.telefono, cl.nombre, cl.direccion_default,
         v.compras_en_ciclo, v.compras_necesarias, v.programa_activo,
         (select count(*) from pedidos p where p.cliente_id = cl.id and p.estado not in ('cancelado', 'pendiente'))::int as total_compras,
         coalesce((
           select json_agg(json_build_object(
                    'id', cu.id, 'codigo', cu.codigo, 'tipo', cu.tipo, 'valor', cu.valor, 'tamano', cu.tamano,
                    'vence_en', cu.vence_en, 'producto_id', cu.producto_id,
                    'producto_nombre', p.nombre, 'producto_categoria', p.categoria)
                  order by cu.creado_en)
             from cupones cu left join productos p on p.id = cu.producto_id
            where cu.cliente_id = cl.id and cu.estado = 'disponible' and (cu.vence_en is null or cu.vence_en > now())
         ), '[]'::json) as cupones
    from clientes cl
    join v_progreso_fidelidad v on v.cliente_id = cl.id`

export async function buscarClientes(texto: string): Promise<ClienteCaja[]> {
  await requireRol('dueno', 'cajero')
  const t = texto.trim()
  if (t.length < 2) return []
  const soloDigitos = t.replace(/\D/g, '')

  return q<ClienteCaja>(
    `${SELECT_CLIENTE_CAJA}
      where ($2 <> '' and regexp_replace(cl.telefono, '\\D', '', 'g') like '%' || $2 || '%')
         or cl.nombre ilike '%' || $1 || '%'
      order by cl.nombre nulls last
      limit 6`,
    [t, soloDigitos.length >= 3 ? soloDigitos : '']
  )
}

/** Cliente ya elegido (ej. "Nueva venta" desde su ficha). */
export async function clienteCajaPorId(id: string): Promise<ClienteCaja | null> {
  await requireRol('dueno', 'cajero')
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const r = await q<ClienteCaja>(`${SELECT_CLIENTE_CAJA} where cl.id = $1`, [id])
  return r[0] ?? null
}

function volverCaja(cat: string, extra = '') {
  const c = cat.replace(/[^a-z_]/g, '') || 'hamburguesa'
  return `/ventas/nueva?cat=${c}${extra}`
}

export async function agregarLineaTicket(formData: FormData): Promise<void> {
  await requireRol('dueno', 'cajero')
  const productoId = String(formData.get('producto_id') || '')
  const tamanoRaw = String(formData.get('tamano') || 'simple')
  const cat = String(formData.get('cat') || '')
  const tamano: Tamano = tamanoRaw === 'doble' || tamanoRaw === 'triple' ? tamanoRaw : 'simple'
  if (!productoId) redirect(volverCaja(cat, `&error=${encodeURIComponent('Elegí un producto.')}`))

  const base = formData.getAll('base').map(String)
  const lleva = new Set(formData.getAll('lleva').map(String))
  const quita = base.filter(id => id && !lleva.has(id))
  const cobrar = new Set(formData.getAll('cobrar').map(String))
  const extras = formData.getAll('extra').map(String).filter(id => id && !quita.includes(id)).map(id => ({
    id,
    cobrar: cobrar.has(id),
  }))
  const nueva: LineaTicket = { producto_id: productoId, tamano, cantidad: 1, quita, extras }
  const lineas = await leerTicket()
  const reemplazar = Number(formData.get('reemplazar'))
  if (Number.isInteger(reemplazar) && reemplazar >= 0 && reemplazar < lineas.length) {
    nueva.cantidad = lineas[reemplazar].cantidad
    lineas[reemplazar] = nueva
  } else {
    const i = lineas.findIndex(l => firmaLinea(l) === firmaLinea(nueva))
    if (i >= 0) lineas[i].cantidad = Math.min(99, lineas[i].cantidad + 1)
    else lineas.push(nueva)
  }
  await guardarTicket(lineas)
  redirect(volverCaja(cat))
}

/** Agrega (o reemplaza) una promo armada en el ticket de la caja. */
export async function agregarPromoTicket(d: {
  promo_id: string
  comp: { quita: string[]; extras: { id: string; cobrar: boolean }[] }[]
  reemplazar?: number | null
}): Promise<void> {
  await requireRol('dueno', 'cajero')
  const comp = (Array.isArray(d.comp) ? d.comp : []).slice(0, 50).map(a => ({
    quita: (a?.quita ?? []).filter(x => typeof x === 'string' && x),
    extras: (a?.extras ?? []).filter(e => e && typeof e.id === 'string' && e.id).map(e => ({ id: e.id, cobrar: !!e.cobrar })),
  }))
  const nueva: LineaTicket = { producto_id: String(d.promo_id || ''), tamano: 'simple', cantidad: 1, quita: [], extras: [], comp }
  if (!nueva.producto_id) redirect(volverCaja('promo', `&error=${encodeURIComponent('Elegí una promo.')}`))
  const lineas = await leerTicket()
  const r = d.reemplazar
  if (r != null && Number.isInteger(r) && r >= 0 && r < lineas.length) {
    nueva.cantidad = lineas[r].cantidad
    lineas[r] = nueva
  } else {
    const i = lineas.findIndex(l => firmaLinea(l) === firmaLinea(nueva))
    if (i >= 0) lineas[i].cantidad = Math.min(99, lineas[i].cantidad + 1)
    else lineas.push(nueva)
  }
  await guardarTicket(lineas)
  redirect(volverCaja('promo'))
}

export async function cambiarLineaTicket(formData: FormData): Promise<void> {
  await requireRol('dueno', 'cajero')
  const cat = String(formData.get('cat') || '')
  const idx = Number(formData.get('idx'))
  const delta = Number(formData.get('delta'))
  const lineas = await leerTicket()
  if (Number.isInteger(idx) && lineas[idx] && Number.isFinite(delta)) {
    lineas[idx].cantidad += delta
    if (lineas[idx].cantidad <= 0) lineas.splice(idx, 1)
    await guardarTicket(lineas)
  }
  redirect(volverCaja(cat))
}

export async function vaciarTicket(formData: FormData): Promise<void> {
  await requireRol('dueno', 'cajero')
  await guardarTicket([])
  redirect(volverCaja(String(formData.get('cat') || '')))
}

export async function registrarVentaDesdeForm(formData: FormData): Promise<void> {
  await requireRol('dueno', 'cajero')
  const cat = String(formData.get('cat') || '')
  const { items } = await resolverTicket(await leerTicket())
  if (items.length === 0) redirect(volverCaja(cat, `&error=${encodeURIComponent('Agregá al menos un producto.')}`))

  const canal = String(formData.get('canal') || 'mostrador')
  const modalidad = String(formData.get('modalidad') || 'take_away')
  const medio = String(formData.get('medio_pago') || 'efectivo')
  const estado = String(formData.get('estado') || 'entregado')
  const mesaRaw = String(formData.get('mesa') || '')
  const mesa = mesaRaw ? Number(mesaRaw) : null
  const telefono = String(formData.get('telefono') || '').trim()
  const nombre = String(formData.get('nombre') || '').trim()
  const direccion = String(formData.get('direccion') || '').trim()
  const notas = String(formData.get('notas') || '').trim()
  const cuponRaw = String(formData.get('cupon_id') || '')
  const cuponId = /^[0-9a-f-]{36}$/i.test(cuponRaw) ? cuponRaw : null

  const r = await crearVenta({
    cliente: telefono ? { telefono, nombre: nombre || null, direccion: null } : null,
    canal,
    modalidad,
    medio_pago: medio,
    estado,
    direccion_entrega: modalidad === 'delivery' ? direccion : null,
    notas: notas || null,
    mesa: modalidad === 'salon' ? mesa : null,
    items,
    cupon_id: cuponId,
  })
  if (!r.ok) redirect(volverCaja(cat, `&error=${encodeURIComponent(r.error ?? 'No se pudo registrar la venta.')}`))
  await guardarTicket([])
  const premio = r.cuponGanado ? `&premio=${encodeURIComponent(r.cuponGanado.codigo)}` : ''
  redirect(`/ventas?vista=lista&periodo=hoy&ok=${r.numero}${premio}`)
}

class ErrorVisible extends Error {}

/**
 * Corrige datos de una venta ya cargada que no cambian lo que se vendió:
 * medio de pago (lo más común: "era transferencia, no efectivo"), canal, dirección y notas.
 * Para cambiar productos: cancelar la venta y cargarla de nuevo.
 * El cajero sólo corrige ventas del turno (caja abierta o de hoy); el dueño, cualquiera.
 */
export async function corregirVenta(id: string, d: {
  medio_pago: string
  canal: string
  direccion_entrega: string | null
  notas: string | null
}): Promise<{ ok?: true; error?: string; aviso?: string }> {
  const { rol } = await requireRol('dueno', 'cajero')
  if (!(d.medio_pago in MEDIOS_PAGO)) return { error: 'Medio de pago inválido.' }
  if (!(d.canal in CANALES)) return { error: 'Canal inválido.' }
  try {
    const aviso = await tx(async c => {
      const r = await c.query(
        `select p.creado_en, p.modalidad,
                (p.creado_en >= coalesce((select abierta_en from cajas where cerrada_en is null), now() + interval '1 day')
                  or (p.creado_en at time zone 'America/Argentina/Buenos_Aires')::date = (now() at time zone 'America/Argentina/Buenos_Aires')::date) as del_turno,
                exists (select 1 from cajas cj where cj.cerrada_en is not null and p.creado_en >= cj.abierta_en and p.creado_en < cj.cerrada_en) as en_caja_cerrada
           from pedidos p where p.id = $1 for update`,
        [id],
      )
      const v = r.rows[0]
      if (!v) throw new ErrorVisible('La venta no existe.')
      if (rol !== 'dueno' && !v.del_turno) throw new ErrorVisible('Sólo el dueño puede corregir ventas de otros días.')
      if (v.modalidad === 'delivery' && !d.direccion_entrega?.trim()) throw new ErrorVisible('Un delivery necesita la dirección.')
      await c.query(
        `update pedidos set medio_pago = $2, canal = $3, direccion_entrega = nullif($4, ''), notas = nullif($5, '') where id = $1`,
        [id, d.medio_pago, d.canal, d.direccion_entrega?.trim().slice(0, 200) ?? '', d.notas?.trim().slice(0, 500) ?? ''],
      )
      return v.en_caja_cerrada ? 'Ojo: esta venta es de una caja ya cerrada; el cierre guardado no cambia.' : undefined
    })
    revalidatePath('/', 'layout')
    return { ok: true, aviso }
  } catch (e) {
    if (e instanceof ErrorVisible) return { error: e.message }
    return { error: mensajeError(e) }
  }
}
