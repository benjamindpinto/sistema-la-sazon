import 'server-only'
import { q } from '@/lib/db'

export type ModCocina = { accion: 'quitar' | 'agregar'; insumo: string; componente: number | null; producto: string | null }
export type ItemCocina = {
  cantidad: number
  nombre: string
  categoria: string
  tamano: string
  regalo: boolean
  mods: ModCocina[]
  /** Promos: lo que incluye */
  incluye: { nombre: string; tamano: string; cantidad: number; categoria: string }[]
}
export type PedidoCocina = {
  id: string
  numero: number
  estado: 'pendiente' | 'en_preparacion'
  modalidad: string
  canal: string
  origen: string
  mesa: number | null
  cliente: string | null
  notas: string | null
  /** Lo que escribió el cliente o el cajero, sin el armado (que ya se ve en cada ítem). */
  nota: string | null
  creado_en: string
  items: ItemCocina[]
}

/** Lo que tiene que ver la cocina: pedidos nuevos y en preparación, del más viejo al más nuevo. */
export async function pedidosCocina(): Promise<PedidoCocina[]> {
  const filas = await q<Omit<PedidoCocina, 'nota'>>(
    `select p.id, p.numero, p.estado, p.modalidad, p.canal, p.origen, p.mesa, c.nombre as cliente, p.notas, p.creado_en,
            coalesce((
              select json_agg(json_build_object(
                       'cantidad', pi.cantidad, 'nombre', pr.nombre, 'categoria', pr.categoria,
                       'tamano', pi.tamano, 'regalo', pi.es_regalo,
                       'mods', coalesce((
                         select json_agg(json_build_object('accion', m.accion, 'insumo', i.nombre,
                                                           'componente', m.componente, 'producto', cp.nombre)
                                         order by m.componente nulls first, m.accion desc, i.nombre)
                           from pedido_item_mods m
                           join insumos i on i.id = m.insumo_id
                           left join productos cp on cp.id = m.componente_producto_id
                          where m.pedido_item_id = pi.id), '[]'::json),
                       'incluye', coalesce((
                         select json_agg(json_build_object('nombre', pp.nombre, 'tamano', px.tamano,
                                                           'cantidad', px.cantidad, 'categoria', pp.categoria)
                                         order by px.orden, px.id)
                           from promo_items px join productos pp on pp.id = px.producto_id
                          where px.promo_id = pi.producto_id), '[]'::json)
                     ) order by pr.categoria, pr.nombre)
                from pedido_items pi join productos pr on pr.id = pi.producto_id
               where pi.pedido_id = p.id), '[]'::json) as items
       from pedidos p
       left join clientes c on c.id = p.cliente_id
      where p.estado in ('pendiente', 'en_preparacion')
        and p.creado_en > now() - interval '18 hours'
      order by p.creado_en`,
  )
  return filas.map(p => ({ ...p, nota: notaParaCocina(p.notas, p.items) }))
}

/**
 * Las notas guardadas son: [origen de la carta] · [nota del cliente/cajero] · [armado de cada ítem].
 * La cocina ya ve el armado ítem por ítem, así que se queda sólo con la nota escrita.
 */
function notaParaCocina(notas: string | null, items: ItemCocina[]): string | null {
  if (!notas) return null
  let s = notas.replace(/^Pedido desde carta · (mesa \d+|WhatsApp)( · )?/, '')
  let corte = s.length
  for (const it of items) {
    if (!it.mods.length) continue
    const clave = `${it.nombre}: `
    if (s.startsWith(clave)) corte = 0
    const i = s.indexOf(` · ${clave}`)
    if (i >= 0) corte = Math.min(corte, i)
  }
  s = s.slice(0, corte).trim()
  return s || null
}
