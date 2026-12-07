'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRol } from '@/lib/dal'
import { CATEGORIAS, tamanosDe } from '@/lib/catalogo'
import { capaDe } from '@/lib/datos/recetas'
import { mensajeError, q, q1, tx } from '@/lib/db'
import type { AgregadoDef, PromoItem } from '@/lib/armado'
import type { CapaVisual } from '@/lib/armado'

export interface DatosProducto {
  categoria: string
  nombre: string
  descripcion: string | null
  precio_simple: number
  precio_doble: number | null
  precio_triple: number | null
}

type Resultado = { ok?: true; error?: string; id?: string }

export async function guardarProducto(d: DatosProducto, id?: string): Promise<Resultado> {
  await requireRol('dueno')
  if (!d.nombre.trim()) return { error: 'Falta el nombre.' }
  if (!(d.categoria in CATEGORIAS)) return { error: 'Categoría inválida.' }
  for (const p of [d.precio_simple, d.precio_doble, d.precio_triple]) {
    if (p != null && !(p >= 0)) return { error: 'Revisá los precios.' }
  }
  if (!(d.precio_simple >= 0)) return { error: 'Falta el precio principal.' }
  try {
    if (id) {
      await q(
        `update productos
            set categoria = $2, nombre = $3, descripcion = nullif($4, ''),
                precio_simple = $5, precio_doble = $6, precio_triple = $7
          where id = $1`,
        [id, d.categoria, d.nombre.trim(), d.descripcion?.trim() ?? '', d.precio_simple, d.precio_doble, d.precio_triple],
      )
      revalidatePath('/', 'layout')
      return { ok: true, id }
    }
    const row = await q1<{ id: string }>(
      `insert into productos (categoria, nombre, descripcion, precio_simple, precio_doble, precio_triple)
       values ($1, $2, nullif($3, ''), $4, $5, $6)
       returning id`,
      [d.categoria, d.nombre.trim(), d.descripcion?.trim() ?? '', d.precio_simple, d.precio_doble, d.precio_triple],
    )
    revalidatePath('/', 'layout')
    return { ok: true, id: row?.id }
  } catch (err) {
    return { error: mensajeError(err, 'No se pudo guardar el producto.') }
  }
}

export async function toggleProducto(id: string, activo: boolean): Promise<Resultado> {
  await requireRol('dueno')
  if (!id) return { error: 'Producto inválido.' }
  await q('update productos set activo = $2 where id = $1', [id, activo])
  revalidatePath('/', 'layout')
  return { ok: true }
}

export interface ItemReceta {
  insumo_id: string
  cant_simple: number
  cant_doble: number
  cant_triple: number
  capa?: CapaVisual
  etiqueta?: string
  escala_con_tamano?: boolean
}

export async function guardarAgregado(d: {
  id?: string
  nombre: string
  precio: number
  grupo: AgregadoDef['grupo']
  capa: CapaVisual
  cobrar_por_defecto: boolean
  para?: 'hamburguesa' | 'pizzita'
  cantidad: number
}): Promise<Resultado> {
  await requireRol('dueno')
  if (!d.nombre.trim()) return { error: 'Falta el nombre.' }
  if (!(d.precio >= 0)) return { error: 'Revisá el precio.' }
  if (!(d.cantidad > 0)) return { error: 'La cantidad que descuenta del stock tiene que ser mayor a 0.' }
  if (!['aderezo', 'topping', 'extra'].includes(d.grupo)) return { error: 'Grupo inválido.' }
  const para = d.para === 'pizzita' ? 'pizzita' : 'hamburguesa'
  try {
    if (d.id) {
      await q(
        `update agregados
            set precio = $2, grupo = $3, capa = $4, cobrar_por_defecto = $5, para = $6, cantidad = $7
          where id = $1`,
        [d.id, d.precio, d.grupo, d.capa, d.cobrar_por_defecto, para, d.cantidad],
      )
      const ins = await q1<{ insumo_id: string }>('select insumo_id from agregados where id = $1', [d.id])
      if (ins) await q('update insumos set nombre = $2 where id = $1', [ins.insumo_id, d.nombre.trim()])
      revalidatePath('/', 'layout')
      return { ok: true, id: d.id }
    }
    const id = await tx(async c => {
      const ya = await c.query('select id from insumos where lower(nombre) = lower($1)', [d.nombre.trim()])
      let insumoId: string = ya.rows[0]?.id
      if (!insumoId) {
        const nuevo = await c.query(
          `insert into insumos (nombre, categoria, unidad, unidad_compra, equivalencia)
           values ($1, 'Otros', 'unidad', 'unidad', 1)
           returning id`,
          [d.nombre.trim()],
        )
        insumoId = nuevo.rows[0].id
      }
      const row = await c.query(
        `insert into agregados (insumo_id, para, precio, grupo, capa, cobrar_por_defecto, cantidad)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (insumo_id, para) do update
           set precio = excluded.precio, grupo = excluded.grupo, capa = excluded.capa,
               cobrar_por_defecto = excluded.cobrar_por_defecto, cantidad = excluded.cantidad, activo = true
         returning id`,
        [insumoId, para, d.precio, d.grupo, d.capa, d.cobrar_por_defecto, d.cantidad],
      )
      return row.rows[0].id as string
    })
    revalidatePath('/', 'layout')
    return { ok: true, id }
  } catch (err) {
    return { error: mensajeError(err, 'No se pudo guardar el agregado.') }
  }
}

export async function toggleAgregado(id: string, activo: boolean): Promise<Resultado> {
  await requireRol('dueno')
  if (!id) return { error: 'Agregado inválido.' }
  await q('update agregados set activo = $2 where id = $1', [id, activo])
  revalidatePath('/', 'layout')
  return { ok: true }
}

/** Preview mock: guarda la receta en memoria (orden de capas inclusive). */
export async function guardarReceta(productoId: string, items: ItemReceta[]): Promise<Resultado> {
  await requireRol('dueno')
  if (!productoId) return { error: 'Producto inválido.' }
  const validos = items.filter(i => i.insumo_id)
  for (const i of validos) {
    if ([i.cant_simple, i.cant_doble, i.cant_triple].some(n => !(n >= 0))) {
      return { error: 'Las cantidades no pueden ser negativas.' }
    }
  }
  const porInsumo = new Map<string, ItemReceta>()
  for (const i of validos) {
    const prev = porInsumo.get(i.insumo_id)
    if (!prev) porInsumo.set(i.insumo_id, { ...i })
    else {
      prev.cant_simple += i.cant_simple
      prev.cant_doble += i.cant_doble
      prev.cant_triple += i.cant_triple
    }
  }
  try {
    await tx(async c => {
      await c.query('delete from receta_items where producto_id = $1', [productoId])
      for (const i of porInsumo.values()) {
        await c.query(
          `insert into receta_items (producto_id, insumo_id, cant_simple, cant_doble, cant_triple)
           values ($1, $2, $3, $4, $5)`,
          [productoId, i.insumo_id, i.cant_simple, i.cant_doble, i.cant_triple],
        )
      }
    })
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (err) {
    return { error: mensajeError(err, 'No se pudo guardar la receta.') }
  }
}

function itemsDesdeForm(formData: FormData): ItemReceta[] {
  const ids = [...new Set(formData.getAll('ids').map(String).filter(Boolean))]
  const num = (id: string, campo: string) => {
    const n = Number(String(formData.get(`${campo}:${id}`) ?? '0').replace(',', '.'))
    return Number.isFinite(n) && n >= 0 ? n : 0
  }
  return ids.map(id => ({
    insumo_id: id,
    cant_simple: num(id, 'simple'),
    cant_doble: num(id, 'doble'),
    cant_triple: num(id, 'triple'),
  }))
}

function cantsDefault(capa: string, grupo?: string) {
  if (capa === 'aros') return { s: 3, d: 3, t: 4 }
  if (capa === 'huevo' || capa === 'carne' || capa === 'pan_abajo' || capa === 'caja' || capa === 'masa') return { s: 1, d: 1, t: 1 }
  if (capa === 'cheddar' || capa === 'panceta') return { s: 1, d: 2, t: 3 }
  if (grupo === 'aderezo') return { s: 25, d: 30, t: 35 }
  return { s: 20, d: 25, t: 30 }
}

const CAPAS_BASE = new Set(['pan_arriba', 'pan_abajo', 'carne', 'caja', 'masa'])

function volverReceta(productoId: string, formData: FormData, extra = '') {
  const tamano = String(formData.get('tamano') || 'simple')
  const t = tamano === 'doble' || tamano === 'triple' ? tamano : 'simple'
  return `/menu/${productoId}?tamano=${t}&editar=1${extra}`
}

export async function guardarRecetaDesdeForm(formData: FormData): Promise<void> {
  const productoId = String(formData.get('producto_id') || '')
  const r = await guardarReceta(productoId, itemsDesdeForm(formData))
  if (r.error) redirect(volverReceta(productoId, formData, `&error=${encodeURIComponent(r.error)}`))
  const tamano = String(formData.get('tamano') || 'simple')
  const t = tamano === 'doble' || tamano === 'triple' ? tamano : 'simple'
  redirect(`/menu/${productoId}?tamano=${t}&aviso=1`)
}

export async function sumarComponenteDesdeForm(formData: FormData): Promise<void> {
  const productoId = String(formData.get('producto_id') || '')
  const sumarId = String(formData.get('sumar_id') || '')
  if (!sumarId) {
    redirect(volverReceta(productoId, formData, `&error=${encodeURIComponent('Elegí un componente para sumar.')}`))
  }
  const ins = await q1<{ nombre: string }>('select nombre from insumos where id = $1 and activo', [sumarId])
  if (!ins) {
    redirect(volverReceta(productoId, formData, `&error=${encodeURIComponent('Ese insumo no está en el stock.')}`))
  }
  const prod = await q1<{ categoria: string }>('select categoria from productos where id = $1', [productoId])
  const para = prod?.categoria === 'pizzita' ? 'pizzita' : 'hamburguesa'
  const agg = await q1<{ capa: string; grupo: string }>(
    'select capa, grupo from agregados where insumo_id = $1 and para = $2',
    [sumarId, para],
  )
  const capa = agg?.capa || capaDe(ins.nombre)
  const c = cantsDefault(capa, agg?.grupo)
  const items = itemsDesdeForm(formData).filter(i => i.insumo_id !== sumarId)
  items.push({ insumo_id: sumarId, cant_simple: c.s, cant_doble: c.d, cant_triple: c.t })
  const r = await guardarReceta(productoId, items)
  if (r.error) redirect(volverReceta(productoId, formData, `&error=${encodeURIComponent(r.error)}`))
  redirect(volverReceta(productoId, formData, '&aviso=sumado'))
}

export async function sacarComponenteDesdeForm(formData: FormData): Promise<void> {
  const productoId = String(formData.get('producto_id') || '')
  const sacar = String(formData.get('sacar') || '')
  if (!sacar) redirect(volverReceta(productoId, formData, `&error=${encodeURIComponent('No se pudo sacar ese componente.')}`))
  const ins = await q1<{ nombre: string }>('select nombre from insumos where id = $1', [sacar])
  if (ins && CAPAS_BASE.has(capaDe(ins.nombre))) {
    redirect(volverReceta(productoId, formData, `&error=${encodeURIComponent('El pan, la carne y la caja se quedan en la receta.')}`))
  }
  const items = itemsDesdeForm(formData).filter(i => i.insumo_id !== sacar)
  const r = await guardarReceta(productoId, items)
  if (r.error) redirect(volverReceta(productoId, formData, `&error=${encodeURIComponent(r.error)}`))
  redirect(volverReceta(productoId, formData, '&aviso=sacado'))
}

function numCampo(formData: FormData, clave: string): number | null {
  const raw = String(formData.get(clave) ?? '').trim().replace(',', '.')
  if (!raw) return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

export async function guardarProductoDesdeForm(formData: FormData): Promise<void> {
  const id = String(formData.get('id') || '') || undefined
  const categoria = String(formData.get('categoria') || '')
  const tamanos = tamanosDe(categoria)
  const precioSimple = numCampo(formData, 'precio_simple')
  if (precioSimple == null) {
    const destino = id ? `/menu?editar=${id}` : '/menu?nuevo=1'
    redirect(`${destino}&error=${encodeURIComponent('Falta el precio principal.')}`)
  }
  const r = await guardarProducto({
    categoria,
    nombre: String(formData.get('nombre') || ''),
    descripcion: String(formData.get('descripcion') || '') || null,
    precio_simple: precioSimple ?? Number.NaN,
    precio_doble: tamanos.includes('doble') ? numCampo(formData, 'precio_doble') : null,
    precio_triple: tamanos.includes('triple') ? numCampo(formData, 'precio_triple') : null,
  }, id)
  if (r.error || !r.id) {
    const destino = id ? `/menu?editar=${id}` : '/menu?nuevo=1'
    redirect(`${destino}&error=${encodeURIComponent(r.error ?? 'No se pudo guardar.')}`)
  }
  if (!id) redirect(`/menu/${r.id}?editar=1`)
  redirect('/menu?aviso=producto')
}

export async function toggleProductoDesdeForm(formData: FormData): Promise<void> {
  const id = String(formData.get('id') || '')
  await toggleProducto(id, formData.get('activo') === '1')
  redirect('/menu')
}

export async function guardarAgregadoDesdeForm(formData: FormData): Promise<void> {
  const id = String(formData.get('id') || '') || undefined
  const para = formData.get('para') === 'pizzita' ? 'pizzita' : 'hamburguesa'
  const grupo = String(formData.get('grupo') || 'topping') as AgregadoDef['grupo']
  const capa = String(formData.get('capa') || 'lechuga') as CapaVisual
  const precio = numCampo(formData, 'precio')
  const r = await guardarAgregado({
    id,
    nombre: String(formData.get('nombre') || ''),
    precio: precio ?? Number.NaN,
    grupo,
    capa,
    para,
    cobrar_por_defecto: formData.get('cobrar') === '1',
    cantidad: numCampo(formData, 'cantidad') ?? Number.NaN,
  })
  if (r.error) {
    const destino = id ? `/menu?vista=agregados&editar=${id}` : '/menu?vista=agregados&nuevo=1'
    redirect(`${destino}&error=${encodeURIComponent(r.error)}`)
  }
  redirect('/menu?vista=agregados&aviso=agregado')
}

export async function toggleAgregadoDesdeForm(formData: FormData): Promise<void> {
  const id = String(formData.get('id') || '')
  await toggleAgregado(id, formData.get('activo') === '1')
  redirect('/menu?vista=agregados')
}

/** Preview mock: contenido de promo = productos del menú (no insumos). */
class ErrorPromo extends Error {}

export async function guardarPromo(promoId: string, items: PromoItem[]): Promise<Resultado> {
  await requireRol('dueno')
  if (!promoId) return { error: 'Promo inválida.' }
  if (items.length > 20) return { error: 'Demasiados productos en la promo.' }
  for (const i of items) {
    if (!i.producto_id) return { error: 'Elegí un producto en cada fila.' }
    if (!Number.isInteger(i.cantidad) || i.cantidad < 1 || i.cantidad > 20) return { error: 'Las cantidades van de 1 a 20.' }
    if (!['simple', 'doble', 'triple'].includes(i.tamano)) return { error: 'Tamaño inválido.' }
  }
  try {
    await tx(async c => {
      const promo = await c.query(`select categoria from productos where id = $1 for update`, [promoId])
      if (promo.rows[0]?.categoria !== 'promo') throw new ErrorPromo('No es una promo.')
      if (items.length) {
        const ok = await c.query(
          `select id from productos where id = any($1::uuid[]) and categoria <> 'promo' and id <> $2`,
          [[...new Set(items.map(i => i.producto_id))], promoId],
        )
        if (ok.rowCount !== new Set(items.map(i => i.producto_id)).size) throw new ErrorPromo('Un producto de la promo no es válido.')
      }
      await c.query(`delete from promo_items where promo_id = $1`, [promoId])
      for (const [orden, i] of items.entries()) {
        await c.query(
          `insert into promo_items (promo_id, producto_id, tamano, cantidad, orden) values ($1, $2, $3, $4, $5)`,
          [promoId, i.producto_id, i.tamano, i.cantidad, orden],
        )
      }
    })
  } catch (err) {
    return { error: err instanceof ErrorPromo ? err.message : mensajeError(err) }
  }
  revalidatePath('/', 'layout')
  return { ok: true }
}
