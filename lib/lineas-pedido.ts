import 'server-only'
import type { PoolClient } from 'pg'
import { precioDe, type Tamano } from '@/lib/catalogo'

export class ErrorLinea extends Error {}

export type ModEntrada = { insumo_id: string; accion: 'quitar' | 'agregar'; cobrar?: boolean }

export type LineaEntrada = {
  producto_id: string
  tamano: Tamano
  cantidad: number
  mods?: ModEntrada[]
  /**
   * Sólo promos: el armado de cada unidad que incluye, en el orden de la promo
   * (Dúo La Sazón → [primera, segunda]). Si no viene, va todo como en la carta.
   */
  componentes?: { mods?: ModEntrada[] }[]
}

export type ModResuelto = {
  insumo_id: string
  accion: 'quitar' | 'agregar'
  cantidad: number
  cobrado: boolean
  precio: number
  /** Para promos: a qué unidad de la promo pertenece. */
  componente?: { n: number; producto_id: string; tamano: Tamano }
}

export type LineaResuelta = {
  producto_id: string
  nombre: string
  categoria: string
  tamano: Tamano
  cantidad: number
  /** Precio por unidad: base del tamaño (o de la promo) + agregados cobrados */
  precio: number
  regalo: boolean
  mods: ModResuelto[]
  /** "sin huevo · +panceta" — en promos: "La Sazón 1: sin huevo / Muzza Simple: +pepperoni" */
  detalle: string
}

type Producto = {
  id: string
  nombre: string
  categoria: string
  activo: boolean
  precio_simple: number
  precio_doble: number | null
  precio_triple: number | null
}

/** Unidad de una promo ya expandida: "Dúo La Sazón" → 2 unidades de La Sazón simple. */
type UnidadPromo = { producto_id: string; tamano: Tamano }

/**
 * Arma las líneas de un pedido con los precios y cantidades de la base (nunca los del navegador).
 * - quitar: el insumo tiene que estar en la receta del producto.
 * - agregar: tiene que ser un agregado activo para esa categoría; si se cobra, suma su precio.
 * - promos: precio de la promo; cada unidad que incluye se arma igual que un producto suelto.
 */
export async function resolverLineas(
  c: PoolClient,
  items: LineaEntrada[],
  opts: { soloActivos: boolean; cobrarSiempre: boolean },
): Promise<LineaResuelta[]> {
  const idsPedidos = [...new Set(items.map(i => i.producto_id))]

  // Unidades de cada promo, en orden
  const filasPromo = (await c.query(
    `select px.promo_id, px.producto_id, px.tamano, px.cantidad
       from promo_items px
      where px.promo_id = any($1::uuid[])
      order by px.promo_id, px.orden, px.id`,
    [idsPedidos],
  )).rows as { promo_id: string; producto_id: string; tamano: Tamano; cantidad: number }[]
  const unidadesPromo = new Map<string, UnidadPromo[]>()
  for (const f of filasPromo) {
    const lista = unidadesPromo.get(f.promo_id) ?? []
    for (let k = 0; k < f.cantidad; k++) lista.push({ producto_id: f.producto_id, tamano: f.tamano })
    unidadesPromo.set(f.promo_id, lista)
  }

  const ids = [...new Set([...idsPedidos, ...filasPromo.map(f => f.producto_id)])]
  const prods = (await c.query(
    `select id, nombre, categoria, activo, precio_simple, precio_doble, precio_triple
       from productos where id = any($1::uuid[])`,
    [ids],
  )).rows as Producto[]
  const porId = new Map(prods.map(p => [p.id, p]))

  const todosMods = items.flatMap(i => [...(i.mods ?? []), ...(i.componentes ?? []).flatMap(cp => cp.mods ?? [])])
  const insumoIds = [...new Set(todosMods.map(m => m.insumo_id))]
  const ins = insumoIds.length
    ? (await c.query(
        `select i.id, i.nombre, a.para, a.precio, a.cantidad, a.activo
           from insumos i left join agregados a on a.insumo_id = i.id
          where i.id = any($1::uuid[])`,
        [insumoIds],
      )).rows
    : []
  const enReceta = insumoIds.length
    ? new Set((await c.query(
        `select producto_id || ':' || insumo_id as k from receta_items
          where producto_id = any($1::uuid[]) and insumo_id = any($2::uuid[])`,
        [ids, insumoIds],
      )).rows.map(r => r.k as string))
    : new Set<string>()

  /** Valida y pone precio al armado de un producto (suelto o dentro de una promo). */
  function armar(p: Producto, entrada: ModEntrada[]) {
    const para = p.categoria === 'pizzita' ? 'pizzita' : 'hamburguesa'
    const mods: ModResuelto[] = []
    const partes: string[] = []
    const vistos = new Set<string>()
    let extra = 0
    for (const m of entrada) {
      const clave = `${m.accion}:${m.insumo_id}`
      if (vistos.has(clave)) continue
      vistos.add(clave)
      const nombre = String(ins.find(r => r.id === m.insumo_id)?.nombre ?? '').toLowerCase()
      if (m.accion === 'quitar') {
        if (!enReceta.has(`${p.id}:${m.insumo_id}`)) continue
        mods.push({ insumo_id: m.insumo_id, accion: 'quitar', cantidad: 0, cobrado: false, precio: 0 })
        partes.push(`sin ${nombre}`)
        continue
      }
      if (entrada.some(x => x.accion === 'quitar' && x.insumo_id === m.insumo_id)) continue
      const a = ins.find(r => r.id === m.insumo_id && r.para === para && r.activo)
      if (!a) throw new ErrorLinea(`Un agregado de ${p.nombre} ya no está disponible.`)
      const precio = Number(a.precio)
      const cobrado = (opts.cobrarSiempre || m.cobrar !== false) && precio > 0
      if (cobrado) extra += precio
      mods.push({ insumo_id: m.insumo_id, accion: 'agregar', cantidad: Number(a.cantidad), cobrado, precio: cobrado ? precio : 0 })
      partes.push(cobrado ? `+${nombre}` : `+${nombre} (gratis)`)
    }
    return { mods, extra, detalle: partes.join(' · ') }
  }

  const out: LineaResuelta[] = []
  for (const it of items) {
    const p = porId.get(it.producto_id)
    if (!p || (opts.soloActivos && !p.activo)) throw new ErrorLinea('Un producto ya no está en la carta. Actualizá la página.')

    if (p.categoria === 'promo') {
      const unidades = unidadesPromo.get(p.id) ?? []
      if (!unidades.length) throw new ErrorLinea(`${p.nombre} todavía no tiene productos cargados.`)
      const comps = it.componentes ?? []
      if (comps.length && comps.length !== unidades.length) {
        throw new ErrorLinea(`${p.nombre} cambió. Actualizá la página y armala de nuevo.`)
      }
      const mods: ModResuelto[] = []
      const partes: string[] = []
      let extra = 0
      unidades.forEach((u, i) => {
        const comp = porId.get(u.producto_id)
        if (!comp) throw new ErrorLinea(`${p.nombre} incluye un producto que ya no existe.`)
        const r = armar(comp, comps[i]?.mods ?? [])
        extra += r.extra
        for (const m of r.mods) mods.push({ ...m, componente: { n: i + 1, producto_id: u.producto_id, tamano: u.tamano } })
        if (r.detalle) {
          const repetido = unidades.filter(x => x.producto_id === u.producto_id).length > 1
          const nro = unidades.slice(0, i + 1).filter(x => x.producto_id === u.producto_id).length
          partes.push(`${comp.nombre}${repetido ? ` ${nro}` : ''}: ${r.detalle}`)
        }
      })
      out.push({
        producto_id: p.id,
        nombre: p.nombre,
        categoria: p.categoria,
        tamano: 'simple',
        cantidad: it.cantidad,
        precio: Number(p.precio_simple) + extra,
        regalo: false,
        mods,
        detalle: partes.join(' / '),
      })
      continue
    }

    const base = precioDe(p, it.tamano)
    if (base == null) throw new ErrorLinea(`${p.nombre} no tiene precio para ese tamaño.`)
    const r = armar(p, it.mods ?? [])
    out.push({
      producto_id: it.producto_id,
      nombre: p.nombre,
      categoria: p.categoria,
      tamano: it.tamano,
      cantidad: it.cantidad,
      precio: base + r.extra,
      regalo: false,
      mods: r.mods,
      detalle: r.detalle,
    })
  }
  return out
}

/** Guarda los ítems y su armado. Después hay que llamar a procesar_pedido(). */
export async function insertarLineas(c: PoolClient, pedidoId: string, lineas: LineaResuelta[]) {
  for (const l of lineas) {
    const r = await c.query(
      `insert into pedido_items (pedido_id, producto_id, tamano, cantidad, precio_unitario, es_regalo)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [pedidoId, l.producto_id, l.tamano, l.cantidad, l.precio, l.regalo],
    )
    const itemId: string = r.rows[0].id
    for (const m of l.mods) {
      await c.query(
        `insert into pedido_item_mods
           (pedido_item_id, insumo_id, accion, cantidad, cobrado, precio, componente, componente_producto_id, componente_tamano)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [itemId, m.insumo_id, m.accion, m.cantidad, m.cobrado, m.precio,
          m.componente?.n ?? null, m.componente?.producto_id ?? null, m.componente?.tamano ?? null],
      )
    }
  }
}
