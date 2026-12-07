import { cookies } from 'next/headers'
import { precioDe, type Tamano } from '@/lib/catalogo'
import { q } from '@/lib/db'
import type { ModEntrada } from '@/lib/lineas-pedido'

const NOMBRE = 'ticket_caja'

export type ExtraTicket = { id: string; cobrar: boolean }

export type LineaTicket = {
  producto_id: string
  tamano: Tamano
  cantidad: number
  quita: string[]
  extras: ExtraTicket[]
  /** Promos: armado de cada unidad que incluye, en orden. */
  comp?: ArmadoTicket[]
}

export type ArmadoTicket = { quita: string[]; extras: ExtraTicket[] }

function leerArmado(a: Partial<ArmadoTicket> | null | undefined): ArmadoTicket {
  return {
    quita: Array.isArray(a?.quita) ? a.quita.filter(x => typeof x === 'string' && x) : [],
    extras: Array.isArray(a?.extras)
      ? a.extras.filter(e => e && typeof e.id === 'string' && e.id).map(e => ({ id: e.id, cobrar: !!e.cobrar }))
      : [],
  }
}

export type VistaLinea = {
  producto_id: string
  nombre: string
  categoria: string
  tamano: Tamano
  cantidad: number
  precio: number
  resumen: string
}

export async function leerTicket(): Promise<LineaTicket[]> {
  const raw = (await cookies()).get(NOMBRE)?.value
  if (!raw) return []
  try {
    const data = JSON.parse(raw) as LineaTicket[]
    if (!Array.isArray(data)) return []
    return data
      .filter(l => l && typeof l.producto_id === 'string' && l.cantidad > 0)
      .slice(0, 40)
      .map(l => ({
        producto_id: l.producto_id,
        tamano: l.tamano === 'doble' || l.tamano === 'triple' ? l.tamano : 'simple',
        cantidad: Math.min(99, Math.floor(Number(l.cantidad) || 1)),
        ...leerArmado(l),
        ...(Array.isArray(l.comp) ? { comp: l.comp.slice(0, 50).map(leerArmado) } : {}),
      }))
  } catch {
    return []
  }
}

export async function guardarTicket(lineas: LineaTicket[]) {
  const jar = await cookies()
  if (lineas.length === 0) {
    jar.delete(NOMBRE)
    return
  }
  jar.set(NOMBRE, JSON.stringify(lineas), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  })
}

export function firmaLinea(l: LineaTicket): string {
  const quita = [...l.quita].sort().join(',')
  const extras = [...l.extras].map(e => `${e.id}:${e.cobrar ? 1 : 0}`).sort().join(',')
  const comp: string = (l.comp ?? []).map((c): string => firmaLinea({ producto_id: '', tamano: 'simple', cantidad: 1, ...c })).join('/')
  return `${l.producto_id}|${l.tamano}|${quita}|${extras}|${comp}`
}

function modsDe(a: ArmadoTicket): ModEntrada[] {
  return [
    ...a.quita.map(id => ({ insumo_id: id, accion: 'quitar' as const })),
    ...a.extras.filter(e => !a.quita.includes(e.id)).map(e => ({ insumo_id: e.id, accion: 'agregar' as const, cobrar: e.cobrar })),
  ]
}

/** Lo que se manda a crearVenta: el precio lo recalcula el servidor. */
type ItemTicket = { producto_id: string; tamano: Tamano; cantidad: number; mods: ModEntrada[]; componentes?: { mods: ModEntrada[] }[] }

type ProductoPrecio = {
  id: string
  categoria: string
  nombre: string
  precio_simple: number
  precio_doble: number | null
  precio_triple: number | null
}

export async function resolverTicket(lineas: LineaTicket[]) {
  if (lineas.length === 0) return { vista: [] as VistaLinea[], items: [] as ItemTicket[] }

  const idsProd = [...new Set(lineas.map(l => l.producto_id))]
  const armados = (l: LineaTicket) => [l, ...(l.comp ?? [])]
  const idsIns = [...new Set(lineas.flatMap(l => armados(l).flatMap(a => [...a.quita, ...a.extras.map(e => e.id)])))]
  const productos = await q<ProductoPrecio>(
    `select id, categoria, nombre, precio_simple, precio_doble, precio_triple
       from productos where id = any($1::uuid[])`,
    [idsProd],
  )
  const insumos = idsIns.length
    ? await q<{ id: string; nombre: string }>('select id, nombre from insumos where id = any($1::uuid[])', [idsIns])
    : []
  const agregados = idsIns.length
    ? await q<{ insumo_id: string; para: string; precio: number }>(
        'select insumo_id, para, precio from agregados where insumo_id = any($1::uuid[])',
        [idsIns],
      )
    : []

  // Unidades de cada promo (nombre y categoría de lo que incluye), en orden
  const unidades = await q<{ promo_id: string; nombre: string; categoria: string; cantidad: number }>(
    `select px.promo_id, p.nombre, p.categoria, px.cantidad
       from promo_items px join productos p on p.id = px.producto_id
      where px.promo_id = any($1::uuid[])
      order by px.promo_id, px.orden, px.id`,
    [idsProd],
  )
  const unidadesPromo = new Map<string, { nombre: string; categoria: string }[]>()
  for (const u of unidades) {
    const lista = unidadesPromo.get(u.promo_id) ?? []
    for (let k = 0; k < u.cantidad; k++) lista.push({ nombre: u.nombre, categoria: u.categoria })
    unidadesPromo.set(u.promo_id, lista)
  }

  const porProd = new Map(productos.map(p => [p.id, p]))
  const porIns = new Map(insumos.map(i => [i.id, i.nombre]))
  const vista: VistaLinea[] = []
  const items: ItemTicket[] = []

  /** "sin huevo · +panceta" y lo que suman los extras cobrados */
  function describir(a: ArmadoTicket, categoria: string) {
    const para = categoria === 'pizzita' ? 'pizzita' : 'hamburguesa'
    let extra = 0
    const partes: string[] = []
    for (const id of a.quita) {
      const nombre = porIns.get(id)
      if (nombre) partes.push(`sin ${nombre.toLowerCase()}`)
    }
    for (const e of a.extras) {
      if (a.quita.includes(e.id)) continue
      const nombre = porIns.get(e.id) ?? 'extra'
      const precio = Number(agregados.find(x => x.insumo_id === e.id && x.para === para)?.precio ?? 0)
      if (e.cobrar && precio > 0) {
        extra += precio
        partes.push(`+${nombre.toLowerCase()}`)
      } else {
        partes.push(`+${nombre.toLowerCase()} (gratis)`)
      }
    }
    return { extra, resumen: partes.join(' · ') }
  }

  for (const l of lineas) {
    const p = porProd.get(l.producto_id)
    if (!p) continue

    if (p.categoria === 'promo') {
      const us = unidadesPromo.get(p.id) ?? []
      let extra = 0
      const partes: string[] = []
      us.forEach((u, i) => {
        const a = l.comp?.[i]
        if (!a) return
        const r = describir(a, u.categoria)
        extra += r.extra
        if (r.resumen) {
          const iguales = us.filter(x => x.nombre === u.nombre).length
          const nro = us.slice(0, i + 1).filter(x => x.nombre === u.nombre).length
          partes.push(`${u.nombre}${iguales > 1 ? ` ${nro}` : ''}: ${r.resumen}`)
        }
      })
      vista.push({
        producto_id: p.id,
        nombre: p.nombre,
        categoria: p.categoria,
        tamano: 'simple',
        cantidad: l.cantidad,
        precio: Number(p.precio_simple) + extra,
        resumen: partes.join(' / '),
      })
      items.push({
        producto_id: p.id,
        tamano: 'simple',
        cantidad: l.cantidad,
        mods: [],
        ...(l.comp && l.comp.length === us.length ? { componentes: l.comp.map(a => ({ mods: modsDe(a) })) } : {}),
      })
      continue
    }

    const base = precioDe(p, l.tamano) ?? 0
    const r = describir(l, p.categoria)
    vista.push({
      producto_id: p.id,
      nombre: p.nombre,
      categoria: p.categoria,
      tamano: l.tamano,
      cantidad: l.cantidad,
      precio: base + r.extra,
      resumen: r.resumen,
    })
    items.push({
      producto_id: p.id,
      tamano: l.tamano,
      cantidad: l.cantidad,
      mods: modsDe(l),
    })
  }

  return { vista, items }
}
