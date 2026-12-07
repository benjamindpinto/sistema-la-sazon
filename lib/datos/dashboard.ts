import 'server-only'
import { q, q1 } from '@/lib/db'
import { medianocheAR, rangoPeriodo, type Periodo } from '@/lib/periodo'
import { ZONA_AR } from '@/lib/formato'

/** Ventas que cuentan como vendidas: todo lo que no está cancelado ni esperando confirmación. */
const VENDIDA = `p.estado not in ('cancelado', 'pendiente')`

export type DashKpis = {
  ventas: number
  canceladas: number
  ingresos: number
  cmv: number
  descuentos: number
  clientes: number
  nuevos: number
}
export type DashSerie = { dia: string; ventas: number; ingresos: number }
export type DashProducto = {
  id: string
  nombre: string
  categoria: string
  simple: number
  doble: number
  triple: number
  total: number
  ingresos: number
  costo: number
}
export type DashCanal = { tipo: 'canal' | 'pago'; clave: string; ventas: number; ingresos: number }
export type DashVentaCurso = {
  id: string
  numero: number
  estado: string
  modalidad: string
  total: number
  creado_en: string
  nombre: string | null
}
export type DashStock = {
  id: string
  nombre: string
  unidad: string
  stock_actual: number
  stock_minimo: number
  dias: number | null
}
export type DashAlertas = {
  stock_bajo: number
  cupones_por_vencer: number
  deuda: number
}

export async function getDashboard(periodo: Periodo) {
  const { inicio } = rangoPeriodo(periodo)
  const desde = inicio.toISOString()
  const inicioSerie = medianocheAR(13).toISOString()

  const [kpis, serie, productos, canales, enCurso, stockCritico, alertas] = await Promise.all([
    q1<DashKpis>(
      `select
         count(*) filter (where ${VENDIDA})::int as ventas,
         count(*) filter (where p.estado = 'cancelado')::int as canceladas,
         coalesce(sum(p.total) filter (where ${VENDIDA}), 0) as ingresos,
         coalesce(sum((select sum(pi.costo_unitario * pi.cantidad) from pedido_items pi where pi.pedido_id = p.id))
                  filter (where ${VENDIDA}), 0) as cmv,
         coalesce(sum(p.descuento) filter (where ${VENDIDA}), 0) as descuentos,
         count(distinct p.cliente_id) filter (where ${VENDIDA})::int as clientes,
         (select count(*) from clientes c where c.creado_en >= $1)::int as nuevos
       from pedidos p
      where p.creado_en >= $1`,
      [desde],
    ),
    q<DashSerie>(
      `select to_char(p.creado_en at time zone '${ZONA_AR}', 'YYYY-MM-DD') as dia,
              count(*)::int as ventas, coalesce(sum(p.total), 0) as ingresos
         from pedidos p
        where p.creado_en >= $1 and ${VENDIDA}
        group by 1 order by 1`,
      [inicioSerie],
    ),
    q<DashProducto>(
      `select pr.id, pr.nombre, pr.categoria,
              coalesce(sum(pi.cantidad) filter (where pi.tamano = 'simple'), 0)::int as simple,
              coalesce(sum(pi.cantidad) filter (where pi.tamano = 'doble'), 0)::int as doble,
              coalesce(sum(pi.cantidad) filter (where pi.tamano = 'triple'), 0)::int as triple,
              sum(pi.cantidad)::int as total,
              coalesce(sum(pi.precio_unitario * pi.cantidad) filter (where not pi.es_regalo), 0) as ingresos,
              coalesce(sum(pi.costo_unitario * pi.cantidad), 0) as costo
         from pedido_items pi
         join pedidos p on p.id = pi.pedido_id
         join productos pr on pr.id = pi.producto_id
        where p.creado_en >= $1 and ${VENDIDA}
        group by pr.id
        order by total desc`,
      [desde],
    ),
    q<DashCanal>(
      `select 'canal' as tipo, p.canal as clave, count(*)::int as ventas, coalesce(sum(p.total), 0) as ingresos
         from pedidos p where p.creado_en >= $1 and ${VENDIDA} group by p.canal
       union all
       select 'pago', p.medio_pago, count(*)::int, coalesce(sum(p.total), 0)
         from pedidos p where p.creado_en >= $1 and ${VENDIDA} group by p.medio_pago
       order by 1, 3 desc`,
      [desde],
    ),
    q<DashVentaCurso>(
      `select p.id, p.numero, p.estado, p.modalidad, p.total, p.creado_en,
              coalesce(c.nombre, case when p.mesa is not null then 'Mesa ' || p.mesa end) as nombre
         from pedidos p left join clientes c on c.id = p.cliente_id
        where p.estado in ('pendiente', 'en_preparacion', 'en_camino')
        order by p.creado_en
        limit 8`,
    ),
    q<DashStock>(
      `select i.id, i.nombre, i.unidad, i.stock_actual, i.stock_minimo,
              case when cons.diario > 0 then i.stock_actual / cons.diario end as dias
         from insumos i
         left join lateral (
           select sum(-m.cantidad) / 30.0 as diario
             from movimientos_stock m
            where m.insumo_id = i.id and m.tipo = 'venta' and m.creado_en >= now() - interval '30 days'
         ) cons on true
        where i.activo and i.stock_actual <= i.stock_minimo
        order by i.stock_actual / nullif(i.stock_minimo, 0)
        limit 6`,
    ),
    q1<DashAlertas>(
      `select
         (select count(*) from insumos where activo and stock_actual <= stock_minimo)::int as stock_bajo,
         (select count(*) from cupones
           where estado = 'disponible' and vence_en between now() and now() + interval '7 days')::int as cupones_por_vencer,
         (select coalesce(sum(total), 0) from compras where estado = 'recibida' and not pagada) as deuda`,
    ),
  ])

  return {
    kpis: kpis ?? { ventas: 0, canceladas: 0, ingresos: 0, cmv: 0, descuentos: 0, clientes: 0, nuevos: 0 },
    serie,
    productos,
    canales,
    enCurso,
    stockCritico,
    alertas: alertas ?? { stock_bajo: 0, cupones_por_vencer: 0, deuda: 0 },
  }
}
