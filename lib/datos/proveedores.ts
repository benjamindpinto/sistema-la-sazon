import 'server-only'
import { q } from '@/lib/db'
import type { PrecioComparar, PrecioFicha } from '@/lib/tipos-proveedores'

/** Precio vigente de cada proveedor × insumo, y el anterior si cambió. */
export async function listarPreciosComparar(): Promise<PrecioComparar[]> {
  return q<PrecioComparar>(
    `select pr.id as proveedor_id, pr.nombre as proveedor,
            i.id as insumo_id, i.nombre as insumo, i.categoria, i.unidad_compra,
            v.precio, v.fecha::text as fecha,
            (v.fecha < current_date - 45) as viejo
       from (
         select distinct on (proveedor_id, insumo_id)
                proveedor_id, insumo_id, precio, fecha
           from precios_proveedor
          order by proveedor_id, insumo_id, fecha desc, creado_en desc
       ) v
       join proveedores pr on pr.id = v.proveedor_id and pr.activo
       join insumos i on i.id = v.insumo_id
      order by i.nombre, v.precio`,
  )
}

export async function listarPreciosProveedor(proveedorId: string): Promise<PrecioFicha[]> {
  return q<PrecioFicha>(
    `with vigentes as (
       select distinct on (proveedor_id, insumo_id)
              proveedor_id, insumo_id, precio, fecha, origen
         from precios_proveedor
        order by proveedor_id, insumo_id, fecha desc, creado_en desc
     )
     select i.id as insumo_id, i.nombre as insumo, i.unidad_compra,
            v.precio, v.fecha::text as fecha, v.origen,
            (
              select pp.precio from precios_proveedor pp
               where pp.proveedor_id = v.proveedor_id and pp.insumo_id = v.insumo_id
                 and (pp.fecha, pp.creado_en) < (
                   select fecha, creado_en from precios_proveedor
                    where proveedor_id = v.proveedor_id and insumo_id = v.insumo_id
                    order by fecha desc, creado_en desc limit 1
                 )
               order by pp.fecha desc, pp.creado_en desc
               limit 1
            ) as anterior,
            otro.precio as minimo,
            otro.nombre as proveedor_minimo
       from vigentes v
       join insumos i on i.id = v.insumo_id
       left join lateral (
         select g.precio, pr.nombre
           from vigentes g
           join proveedores pr on pr.id = g.proveedor_id
          where g.insumo_id = v.insumo_id and g.proveedor_id <> v.proveedor_id
          order by g.precio asc
          limit 1
       ) otro on true
      where v.proveedor_id = $1
      order by i.nombre`,
    [proveedorId],
  )
}
