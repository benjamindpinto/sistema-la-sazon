'use server'

import { revalidatePath } from 'next/cache'
import { TAMANOS, type Tamano } from '@/lib/catalogo'
import { ErrorLinea, insertarLineas, resolverLineas } from '@/lib/lineas-pedido'
import { normalizarTelefono, telefonoValido } from '@/lib/telefono'
import { mensajeError, tx } from '@/lib/db'
import { mesaValida } from '@/lib/mesa'
import { getConfigLocal, whatsappLocal } from '@/lib/datos/config-local'
import { estadoCarta } from '@/lib/horario'

const MAX_LINEAS = 40
// Límites para que nadie llene la cola (y el stock) de pedidos falsos desde la carta pública.
const MAX_PENDIENTES_MESA = 4 // pedidos pendientes de una misma mesa en 15 minutos
const MAX_PENDIENTES_TELEFONO = 3 // pedidos pendientes de un mismo WhatsApp en 30 minutos
const MAX_PENDIENTES_CARTA = 40 // pedidos pendientes de la carta en total, en 15 minutos
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type ModPedidoCarta = { insumo_id: string; accion: 'quitar' | 'agregar' }

type ItemPedidoCarta = {
  producto_id: string
  tamano: Tamano
  cantidad: number
  /** Lo que el cliente sacó o agregó. El precio de los agregados lo pone el servidor. */
  mods?: ModPedidoCarta[]
  /** Promos: armado de cada producto que incluye, en orden. */
  componentes?: { mods?: ModPedidoCarta[] }[]
}

type ResultadoPedidoCarta =
  | { ok: true; numero: number; total: number; waUrl: string | null }
  | { ok?: false; error: string }

class ErrorVisible extends Error {}

/**
 * Pedido desde la carta pública (sin login).
 * - mesa: salón → entra pendiente a la cola; desde ahí se pasa a cocina.
 * - sin mesa: WhatsApp → entra pendiente y se abre el chat con el pedido armado.
 * Los precios salen siempre de la base, nunca de lo que manda el navegador.
 */
export async function crearPedidoCarta(d: {
  items: ItemPedidoCarta[]
  mesa?: number | null
  /** Código del QR de la mesa */
  token?: string | null
  nombre?: string | null
  telefono?: string | null
  direccion?: string | null
  notas?: string | null
  modo: 'mesa' | 'whatsapp'
}): Promise<ResultadoPedidoCarta> {
  if (!Array.isArray(d.items) || !d.items.length) return { error: 'Agregá al menos un producto.' }
  if (d.items.length > MAX_LINEAS) return { error: 'El pedido tiene demasiados productos.' }
  const cfg = await getConfigLocal()
  const abierta = estadoCarta(cfg)
  if (!abierta.abierta) return { error: abierta.mensaje ?? 'Ahora no estamos tomando pedidos online.' }
  const esMesa = d.modo === 'mesa'
  const mesaOk = esMesa ? mesaValida(d.mesa, d.token, cfg.mesas) : null
  if (esMesa) {
    if (mesaOk == null) return { error: 'Mesa inválida. Escaneá el QR de tu mesa.' }
  } else if (d.modo !== 'whatsapp') {
    return { error: 'Pedido inválido.' }
  }
  const waLocal = whatsappLocal(cfg)
  if (!esMesa && !waLocal) return { error: 'Por ahora no tomamos pedidos por WhatsApp desde la carta.' }
  if (!esMesa && !telefonoValido(d.telefono)) return { error: 'Necesitamos tu WhatsApp con código de área (ej. 381 512 3456).' }
  const telefono = normalizarTelefono(d.telefono) ?? ''
  for (const it of d.items) {
    if (!UUID.test(it.producto_id) || !TAMANOS.includes(it.tamano) || !Number.isInteger(it.cantidad) || it.cantidad < 1 || it.cantidad > 99) {
      return { error: 'Hay un producto con cantidad o tamaño inválido.' }
    }
    if (it.componentes != null && (!Array.isArray(it.componentes) || it.componentes.length > 50)) return { error: 'Hay una promo mal armada.' }
    for (const m of [...(it.mods ?? []), ...(it.componentes ?? []).flatMap(cp => cp?.mods ?? [])]) {
      if (!m || !UUID.test(m.insumo_id) || (m.accion !== 'quitar' && m.accion !== 'agregar')) return { error: 'Hay un producto mal armado.' }
    }
  }

  const mesa = mesaOk
  const nombre = (d.nombre ?? '').trim().slice(0, 80)
  const direccion = (d.direccion ?? '').trim().slice(0, 200)
  const notasCliente = (d.notas ?? '').trim().slice(0, 500)

  try {
    const res = await tx(async c => {
      // 0. Límites contra pedidos falsos (se cuentan sólo los que siguen pendientes)
      const lim = await c.query(
        `select
           count(*) filter (where creado_en > now() - interval '15 minutes') as total,
           count(*) filter (where creado_en > now() - interval '15 minutes' and mesa = $1) as mesa
         from pedidos where origen = 'carta' and estado = 'pendiente'`,
        [mesa],
      )
      if (Number(lim.rows[0].total) >= MAX_PENDIENTES_CARTA) {
        throw new ErrorVisible('Estamos con muchos pedidos. Probá en unos minutos o pedí en el mostrador.')
      }
      if (esMesa && Number(lim.rows[0].mesa) >= MAX_PENDIENTES_MESA) {
        throw new ErrorVisible('Tu mesa ya tiene varios pedidos esperando. Avisá al mozo o esperá a que los confirmen.')
      }
      if (!esMesa) {
        const porTel = await c.query(
          `select count(*) as n from pedidos p join clientes cl on cl.id = p.cliente_id
            where p.origen = 'carta' and p.estado = 'pendiente'
              and p.creado_en > now() - interval '30 minutes'
              and cl.telefono = $1`,
          [telefono],
        )
        if (Number(porTel.rows[0].n) >= MAX_PENDIENTES_TELEFONO) {
          throw new ErrorVisible('Ya tenés pedidos esperando confirmación. Escribinos por WhatsApp.')
        }
      }

      // 1. Productos y agregados, con precios de la base
      const lineas = await resolverLineas(
        c,
        d.items.map(i => ({ producto_id: i.producto_id, tamano: i.tamano, cantidad: i.cantidad, mods: i.mods, componentes: i.componentes })),
        { soloActivos: true, cobrarSiempre: true },
      )
      const total = lineas.reduce((a, l) => a + l.precio * l.cantidad, 0)

      // 2. Cliente (sólo WhatsApp): se crea por su número. Si ya existe, desde la carta
      //    sólo se completan datos vacíos: nadie puede pisar el nombre o la dirección de otro.
      let clienteId: string | null = null
      if (!esMesa) {
        const cli = await c.query(
          `insert into clientes (telefono, nombre, direccion_default)
           values ($1, nullif($2, ''), nullif($3, ''))
           on conflict (telefono) do update set
             nombre = coalesce(clientes.nombre, excluded.nombre),
             direccion_default = coalesce(clientes.direccion_default, excluded.direccion_default)
           returning id`,
          [telefono, nombre, direccion],
        )
        clienteId = cli.rows[0].id
      }

      // 3. Pedido + ítems. Lo armado (sin / extras) va en las notas, igual que en la caja.
      const armado = lineas.filter(l => l.detalle).map(l => `${l.nombre}: ${l.detalle}`)
      const notas = [
        esMesa ? `Pedido desde carta · mesa ${mesa}` : 'Pedido desde carta · WhatsApp',
        esMesa && nombre ? `A nombre de ${nombre}` : null,
        notasCliente || null,
        ...armado,
      ].filter(Boolean).join(' · ')
      const ped = await c.query(
        `insert into pedidos (cliente_id, canal, modalidad, estado, direccion_entrega, medio_pago, subtotal, descuento, total, notas, mesa, origen)
         values ($1, $2, $3, 'pendiente', nullif($4, ''), $5, $6, 0, $6, $7, $8, 'carta')
         returning id, numero`,
        [
          clienteId,
          esMesa ? 'mostrador' : 'whatsapp',
          esMesa ? 'salon' : (direccion ? 'delivery' : 'take_away'),
          esMesa ? '' : direccion,
          esMesa ? 'efectivo' : 'transferencia',
          total,
          notas,
          mesa,
        ],
      )
      const pedidoId: string = ped.rows[0].id
      await insertarLineas(c, pedidoId, lineas)
      // Costo de receta. El stock se descuenta cuando el local lo pasa a cocina,
      // y suma para la fidelización recién cuando se entrega.
      await c.query('select procesar_pedido($1)', [pedidoId])

      return { numero: ped.rows[0].numero as number, total, lineas }
    })

    let waUrl: string | null = null
    if (!esMesa) {
      const texto = [
        `Hola! Pedido desde la carta #${res.numero}`,
        nombre ? `Nombre: ${nombre}` : null,
        `WhatsApp: ${telefono}`,
        direccion ? `Dirección: ${direccion}` : 'Retiro en el local',
        '',
        ...res.lineas.map(l => `• ${l.cantidad}× ${l.nombre} (${l.tamano})${l.detalle ? ` — ${l.detalle}` : ''}`),
        '',
        `Total: $${Math.round(res.total).toLocaleString('es-AR')}`,
        notasCliente ? `Nota: ${notasCliente}` : null,
      ].filter(x => x != null).join('\n')
      waUrl = `https://wa.me/${waLocal}?text=${encodeURIComponent(texto)}`
    }

    revalidatePath('/', 'layout')
    return { ok: true, numero: res.numero, total: res.total, waUrl }
  } catch (err) {
    if (err instanceof ErrorVisible || err instanceof ErrorLinea) return { error: err.message }
    return { error: mensajeError(err, 'No se pudo enviar el pedido. Probá de nuevo.') }
  }
}
