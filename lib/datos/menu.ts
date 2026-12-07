import 'server-only'
import { q, q1 } from '@/lib/db'
import type { AgregadoDef, CapaVisual, LineaReceta, PromoItem } from '@/lib/armado'
import type { ProductoMenu } from '@/components/TablaMenu'
import { capaDe } from '@/lib/datos/recetas'

export async function listarProductosMenu(): Promise<ProductoMenu[]> {
  return q<ProductoMenu>(
    `select p.id, p.categoria, p.nombre, p.descripcion,
            p.precio_simple, p.precio_doble, p.precio_triple, p.activo,
            coalesce(v.costo_simple, 0) as costo_simple,
            coalesce(v.costo_doble, 0) as costo_doble,
            coalesce(v.costo_triple, 0) as costo_triple,
            coalesce(v.insumos_en_receta, 0) as insumos_en_receta,
            coalesce(s.vendidas, 0) as vendidas_30d
       from productos p
       left join v_costo_receta v on v.producto_id = p.id
       left join (
         select pi.producto_id, sum(pi.cantidad)::int as vendidas
           from pedido_items pi
           join pedidos pe on pe.id = pi.pedido_id
          where pe.estado <> 'cancelado'
            and pe.creado_en >= now() - interval '30 days'
          group by pi.producto_id
       ) s on s.producto_id = p.id
      order by p.nombre`,
  )
}

export async function getProductoMenu(id: string): Promise<ProductoMenu | null> {
  return q1<ProductoMenu>(
    `select p.id, p.categoria, p.nombre, p.descripcion,
            p.precio_simple, p.precio_doble, p.precio_triple, p.activo,
            coalesce(v.costo_simple, 0) as costo_simple,
            coalesce(v.costo_doble, 0) as costo_doble,
            coalesce(v.costo_triple, 0) as costo_triple,
            coalesce(v.insumos_en_receta, 0) as insumos_en_receta,
            coalesce((
              select sum(pi.cantidad)::int
                from pedido_items pi
                join pedidos pe on pe.id = pi.pedido_id
               where pi.producto_id = p.id
                 and pe.estado <> 'cancelado'
                 and pe.creado_en >= now() - interval '30 days'
            ), 0) as vendidas_30d
       from productos p
       left join v_costo_receta v on v.producto_id = p.id
      where p.id = $1`,
    [id],
  )
}

export async function recetaDeProducto(id: string): Promise<LineaReceta[]> {
  const filas = await q<{
    insumo_id: string
    nombre: string
    cant_simple: number
    cant_doble: number
    cant_triple: number
  }>(
    `select r.insumo_id, i.nombre, r.cant_simple, r.cant_doble, r.cant_triple
       from receta_items r
       join insumos i on i.id = r.insumo_id
      where r.producto_id = $1
      order by i.nombre`,
    [id],
  )
  return filas.map(f => {
    const capa = capaDe(f.nombre)
    return {
      insumo_id: f.insumo_id,
      capa,
      etiqueta: f.nombre,
      cant_simple: Number(f.cant_simple),
      cant_doble: Number(f.cant_doble),
      cant_triple: Number(f.cant_triple),
      escala_con_tamano: capa === 'carne' || capa === 'cheddar',
    }
  })
}

export async function listarInsumosMenu() {
  return q<{ id: string; nombre: string; unidad: string; costo_unitario: number; stock_actual: number }>(
    `select id, nombre, unidad, costo_unitario, stock_actual
       from insumos
      where activo
      order by nombre`,
  )
}

export async function listarAgregados(para?: 'hamburguesa' | 'pizzita', incluirInactivos = true): Promise<AgregadoDef[]> {
  const filas = await q<{
    id: string
    insumo_id: string
    nombre: string
    precio: number
    grupo: AgregadoDef['grupo']
    capa: string
    cobrar_por_defecto: boolean
    activo: boolean
    para: 'hamburguesa' | 'pizzita'
    cantidad: number
    unidad: string
  }>(
    `select a.id, a.insumo_id, i.nombre, a.precio, a.grupo, a.capa, a.cobrar_por_defecto, a.activo, a.para,
            a.cantidad, i.unidad
       from agregados a
       join insumos i on i.id = a.insumo_id
      where ($1::text is null or a.para = $1)
        and ($2::bool or a.activo)
      order by i.nombre`,
    [para ?? null, incluirInactivos],
  )
  return filas.map(f => ({
    id: para ? f.insumo_id : f.id,
    nombre: f.nombre,
    precio: Number(f.precio),
    cobrar_por_defecto: f.cobrar_por_defecto,
    capa: f.capa as CapaVisual,
    grupo: f.grupo,
    activo: f.activo,
    para: f.para,
    cantidad: Number(f.cantidad),
    unidad: f.unidad,
  }))
}

/** Productos que incluye una promo, en orden. */
export async function itemsPromo(promoId: string): Promise<PromoItem[]> {
  return q<PromoItem>(
    `select producto_id, tamano, cantidad from promo_items where promo_id = $1 order by orden, id`,
    [promoId],
  )
}

/** Todas las promos con lo que incluyen: promo_id → ítems. */
export async function itemsPromos(): Promise<Record<string, PromoItem[]>> {
  const filas = await q<PromoItem & { promo_id: string }>(
    `select promo_id, producto_id, tamano, cantidad from promo_items order by promo_id, orden, id`,
  )
  const out: Record<string, PromoItem[]> = {}
  for (const { promo_id, ...it } of filas) (out[promo_id] ??= []).push(it)
  return out
}
