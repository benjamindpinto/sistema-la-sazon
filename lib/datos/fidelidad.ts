import 'server-only'
import type { ConfigFidelidad } from '@/app/actions/fidelidad'
import { q, q1 } from '@/lib/db'

const VENDIDA = `p.estado not in ('cancelado', 'pendiente')`

export type CuponLista = {
  id: string
  codigo: string
  origen: string
  tipo: string
  valor: number | null
  tamano: string | null
  estado: string
  creado_en: string
  vence_en: string | null
  producto_nombre: string | null
  producto_categoria: string | null
  cliente_id: string
  nombre: string | null
  telefono: string
}

export type ClienteAviso = {
  id: string
  nombre: string | null
  telefono: string
  compras_en_ciclo: number
  compras_necesarias: number
  ultima: string | null
}

export type ClienteDormido = ClienteAviso & {
  compras: number
  /** Cupón de regalo vigente que se le dio después de su última compra (para no regalarle dos veces) */
  cupon_codigo: string | null
}

const SELECT_CUPON = `
  select cu.id, cu.codigo, cu.origen, cu.tipo, cu.valor, cu.tamano, cu.estado, cu.creado_en, cu.vence_en,
         p.nombre as producto_nombre, p.categoria as producto_categoria,
         cl.id as cliente_id, cl.nombre, cl.telefono
    from cupones cu
    join clientes cl on cl.id = cu.cliente_id
    left join productos p on p.id = cu.producto_id`

export function labelOrigenCupon(origen: string) {
  if (origen === 'fidelidad') return 'Por compras'
  if (origen === 'manual') return 'Regalo manual'
  return origen
}

export async function datosFidelidad() {
  const [cfg, productos, stats, cerca, porVencer, dormidos, ultimos] = await Promise.all([
    q1<ConfigFidelidad>(
      `select activo, compras_necesarias, ventana_dias, monto_minimo, premio_tipo, premio_valor,
              premio_producto_id, premio_tamano, vencimiento_dias, mensaje
         from fidelidad_config where id = 1`,
    ),
    q<{ id: string; nombre: string; categoria: string; precio_doble: number | null; precio_triple: number | null }>(
      `select id, nombre, categoria, precio_doble, precio_triple from productos where activo order by categoria, nombre`,
    ),
    q1<{
      emitidos: number; usados: number; vencidos: number; regalado: number
      ventas: number; ventas_identificadas: number; clientes_activos: number
    }>(
      `select
         (select count(*) from cupones where creado_en >= now() - interval '30 days')::int as emitidos,
         (select count(*) from cupones where estado = 'usado' and usado_en >= now() - interval '30 days')::int as usados,
         (select count(*) from cupones where estado = 'disponible' and vence_en between now() - interval '30 days' and now())::int as vencidos,
         (select coalesce(sum(p.descuento), 0) from pedidos p where ${VENDIDA} and p.creado_en >= now() - interval '30 days') as regalado,
         (select count(*) from pedidos p where ${VENDIDA} and p.creado_en >= now() - interval '30 days')::int as ventas,
         (select count(*) from pedidos p where ${VENDIDA} and p.cliente_id is not null and p.creado_en >= now() - interval '30 days')::int as ventas_identificadas,
         (select count(distinct p.cliente_id) from pedidos p where ${VENDIDA} and p.creado_en >= now() - interval '30 days')::int as clientes_activos`,
    ),
    q<ClienteAviso>(
      `select cl.id, cl.nombre, cl.telefono, v.compras_en_ciclo, v.compras_necesarias,
              (select max(p.creado_en) from pedidos p where p.cliente_id = cl.id and ${VENDIDA}) as ultima
         from v_progreso_fidelidad v join clientes cl on cl.id = v.cliente_id
        where v.programa_activo and v.compras_en_ciclo = v.compras_necesarias - 1
        order by ultima desc nulls last
        limit 15`,
    ),
    q<CuponLista>(
      `${SELECT_CUPON}
        where cu.estado = 'disponible' and cu.vence_en between now() and now() + interval '7 days'
        order by cu.vence_en`,
    ),
    q<ClienteDormido>(
      `select x.*,
              (select cu.codigo from cupones cu
                where cu.cliente_id = x.id and cu.origen = 'manual' and cu.estado = 'disponible'
                  and cu.creado_en > x.ultima and (cu.vence_en is null or cu.vence_en > now())
                order by cu.creado_en desc limit 1) as cupon_codigo
         from (
         select cl.id, cl.nombre, cl.telefono, v.compras_en_ciclo, v.compras_necesarias,
                (select max(p.creado_en) from pedidos p where p.cliente_id = cl.id and ${VENDIDA}) as ultima,
                (select count(*) from pedidos p where p.cliente_id = cl.id and ${VENDIDA})::int as compras
           from clientes cl join v_progreso_fidelidad v on v.cliente_id = cl.id
       ) x
        where x.ultima < now() - interval '14 days'
        order by x.compras desc, x.ultima desc
        limit 25`,
    ),
    q<CuponLista>(`${SELECT_CUPON} order by cu.creado_en desc limit 15`),
  ])

  return {
    cfg,
    productos,
    stats: stats ?? { emitidos: 0, usados: 0, vencidos: 0, regalado: 0, ventas: 0, ventas_identificadas: 0, clientes_activos: 0 },
    cerca,
    porVencer,
    dormidos,
    ultimos,
  }
}
