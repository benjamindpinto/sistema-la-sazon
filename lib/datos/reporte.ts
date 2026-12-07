import 'server-only'
import { q, q1 } from '@/lib/db'
import { ZONA_AR } from '@/lib/formato'

const VENDIDA = `p.estado not in ('cancelado', 'pendiente')`

/** Lunes (fecha AR, YYYY-MM-DD) de la semana que contiene `fecha`. */
export function lunesDe(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00-03:00`)
  const dow = (d.getUTCDay() + 6) % 7 // 0 = lunes
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00-03:00`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

function inicioAR(fecha: string) {
  return new Date(`${fecha}T00:00:00-03:00`).toISOString()
}

export type Totales = {
  ventas: number
  ingresos: number
  cmv: number
  descuentos: number
  canceladas: number
  clientes: number
  clientes_nuevos: number
  compras: number
  mermas: number
}

export type FilaProducto = { id: string; nombre: string; categoria: string; unidades: number; ingresos: number; costo: number }
export type FilaDia = { dia: string; ventas: number; ingresos: number }
export type FilaHora = { hora: number; ventas: number }
export type FilaCanal = { clave: string; ventas: number; ingresos: number }
export type FilaMerma = { nombre: string; unidad: string; cantidad: number; costo: number }

async function totales(desde: string, hasta: string): Promise<Totales> {
  const r = await q1<Totales>(
    `select
       count(*) filter (where ${VENDIDA})::int as ventas,
       coalesce(sum(p.total) filter (where ${VENDIDA}), 0) as ingresos,
       coalesce(sum((select sum(pi.costo_unitario * pi.cantidad) from pedido_items pi where pi.pedido_id = p.id))
                filter (where ${VENDIDA}), 0) as cmv,
       coalesce(sum(p.descuento) filter (where ${VENDIDA}), 0) as descuentos,
       count(*) filter (where p.estado = 'cancelado')::int as canceladas,
       count(distinct p.cliente_id) filter (where ${VENDIDA})::int as clientes,
       (select count(*) from clientes c where c.creado_en >= $1 and c.creado_en < $2)::int as clientes_nuevos,
       (select coalesce(sum(total), 0) from compras where estado = 'recibida' and coalesce(recibida_en, pedida_en) >= $1 and coalesce(recibida_en, pedida_en) < $2) as compras,
       (select coalesce(sum(-m.cantidad * coalesce(m.costo_unitario, 0)), 0) from movimientos_stock m
         where m.tipo = 'merma' and m.creado_en >= $1 and m.creado_en < $2) as mermas
     from pedidos p
    where p.creado_en >= $1 and p.creado_en < $2`,
    [desde, hasta],
  )
  return r ?? { ventas: 0, ingresos: 0, cmv: 0, descuentos: 0, canceladas: 0, clientes: 0, clientes_nuevos: 0, compras: 0, mermas: 0 }
}

/** Todo lo de una semana (lunes a domingo) y los totales de la semana anterior para comparar. */
export async function reporteSemana(lunes: string) {
  const desde = inicioAR(lunes)
  const hasta = inicioAR(sumarDias(lunes, 7))
  const desdeAnt = inicioAR(sumarDias(lunes, -7))

  const [actual, anterior, productos, dias, horas, canales, mermas] = await Promise.all([
    totales(desde, hasta),
    totales(desdeAnt, desde),
    q<FilaProducto>(
      `select pr.id, pr.nombre, pr.categoria,
              sum(pi.cantidad)::int as unidades,
              coalesce(sum(pi.precio_unitario * pi.cantidad) filter (where not pi.es_regalo), 0) as ingresos,
              coalesce(sum(pi.costo_unitario * pi.cantidad), 0) as costo
         from pedido_items pi
         join pedidos p on p.id = pi.pedido_id
         join productos pr on pr.id = pi.producto_id
        where p.creado_en >= $1 and p.creado_en < $2 and ${VENDIDA}
        group by pr.id
        order by unidades desc`,
      [desde, hasta],
    ),
    q<FilaDia>(
      `select to_char(p.creado_en at time zone '${ZONA_AR}', 'YYYY-MM-DD') as dia,
              count(*)::int as ventas, coalesce(sum(p.total), 0) as ingresos
         from pedidos p
        where p.creado_en >= $1 and p.creado_en < $2 and ${VENDIDA}
        group by 1 order by 1`,
      [desde, hasta],
    ),
    q<FilaHora>(
      `select extract(hour from p.creado_en at time zone '${ZONA_AR}')::int as hora, count(*)::int as ventas
         from pedidos p
        where p.creado_en >= $1 and p.creado_en < $2 and ${VENDIDA}
        group by 1 order by 1`,
      [desde, hasta],
    ),
    q<FilaCanal>(
      `select p.canal as clave, count(*)::int as ventas, coalesce(sum(p.total), 0) as ingresos
         from pedidos p
        where p.creado_en >= $1 and p.creado_en < $2 and ${VENDIDA}
        group by 1 order by 3 desc`,
      [desde, hasta],
    ),
    q<FilaMerma>(
      `select i.nombre, i.unidad, sum(-m.cantidad) as cantidad, sum(-m.cantidad * coalesce(m.costo_unitario, 0)) as costo
         from movimientos_stock m join insumos i on i.id = m.insumo_id
        where m.tipo = 'merma' and m.creado_en >= $1 and m.creado_en < $2
        group by i.id
        order by costo desc
        limit 8`,
      [desde, hasta],
    ),
  ])

  return { actual, anterior, productos, dias, horas, canales, mermas }
}
