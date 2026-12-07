import 'server-only'
import { q, q1 } from '@/lib/db'
import type { ClienteFila } from '@/components/ListaClientes'
import type { CuponCliente, ProductoPremio } from '@/components/FichaCliente'

export async function listarClientes(): Promise<{ clientes: ClienteFila[]; programaActivo: boolean }> {
  const [clientes, config] = await Promise.all([
    q<ClienteFila>(
      `select cl.id, cl.telefono, cl.nombre, cl.direccion_default, cl.creado_en,
              (select count(*)::int from pedidos p
                where p.cliente_id = cl.id and p.estado <> 'cancelado') as compras,
              (select coalesce(sum(p.total), 0) from pedidos p
                where p.cliente_id = cl.id and p.estado <> 'cancelado') as gastado,
              (select max(p.creado_en) from pedidos p
                where p.cliente_id = cl.id and p.estado <> 'cancelado') as ultima,
              coalesce(v.compras_en_ciclo, 0) as compras_en_ciclo,
              coalesce(v.compras_necesarias, 5) as compras_necesarias,
              (select count(*)::int from cupones c
                where c.cliente_id = cl.id and c.estado = 'disponible') as cupones
         from clientes cl
         left join v_progreso_fidelidad v on v.cliente_id = cl.id
        order by cl.nombre nulls last, cl.telefono`,
    ),
    q1<{ activo: boolean }>('select activo from fidelidad_config where id = 1'),
  ])
  return { clientes, programaActivo: config?.activo ?? false }
}


const VENDIDA = `p.estado not in ('cancelado', 'pendiente')`

export async function getClienteDetalle(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const cliente = await q1<{
    id: string; telefono: string; nombre: string | null; direccion_default: string | null; notas: string | null
    creado_en: string; compras_en_ciclo: number; compras_necesarias: number; programa_activo: boolean
  }>(
    `select cl.id, cl.telefono, cl.nombre, cl.direccion_default, cl.notas, cl.creado_en,
            coalesce(v.compras_en_ciclo, 0) as compras_en_ciclo,
            coalesce(v.compras_necesarias, 5) as compras_necesarias,
            coalesce(v.programa_activo, false) as programa_activo
       from clientes cl left join v_progreso_fidelidad v on v.cliente_id = cl.id
      where cl.id = $1`,
    [id],
  )
  if (!cliente) return null

  const [stats, favoritos, cupones, ventas] = await Promise.all([
    q1<{ compras: number; gastado: number; primera: string | null; ultima: string | null; ahorro: number; dias_sin_venir: number | null }>(
      `select count(*)::int as compras, coalesce(sum(p.total), 0) as gastado,
              min(p.creado_en) as primera, max(p.creado_en) as ultima, coalesce(sum(p.descuento), 0) as ahorro,
              extract(epoch from now() - max(p.creado_en)) / 86400 as dias_sin_venir
         from pedidos p where p.cliente_id = $1 and ${VENDIDA}`,
      [id],
    ),
    q<{ nombre: string; categoria: string; tamano: string; unidades: number }>(
      `select pr.nombre, pr.categoria, pi.tamano, sum(pi.cantidad)::int as unidades
         from pedido_items pi
         join pedidos p on p.id = pi.pedido_id
         join productos pr on pr.id = pi.producto_id
        where p.cliente_id = $1 and ${VENDIDA} and not pi.es_regalo
        group by 1, 2, 3 order by unidades desc limit 4`,
      [id],
    ),
    q<CuponCliente>(
      `select cu.id, cu.codigo, cu.origen, cu.tipo, cu.valor, cu.tamano, cu.estado, cu.creado_en, cu.vence_en,
              cu.usado_en, cu.nota, p.nombre as producto_nombre, p.categoria as producto_categoria,
              po.numero as pedido_origen, pu.numero as pedido_uso
         from cupones cu
         left join productos p on p.id = cu.producto_id
         left join pedidos po on po.id = cu.pedido_origen_id
         left join pedidos pu on pu.id = cu.pedido_uso_id
        where cu.cliente_id = $1
        order by cu.creado_en desc`,
      [id],
    ),
    q<{ id: string; numero: number; estado: string; canal: string; total: number; descuento: number; creado_en: string; detalle: string }>(
      `select p.id, p.numero, p.estado, p.canal, p.total, p.descuento, p.creado_en,
              coalesce((
                select string_agg(pi.cantidad || '× ' || pr.nombre || case when pi.es_regalo then ' (regalo)' else '' end, ', ' order by pi.id)
                  from pedido_items pi join productos pr on pr.id = pi.producto_id
                 where pi.pedido_id = p.id
              ), '') as detalle
         from pedidos p where p.cliente_id = $1
        order by p.creado_en desc limit 40`,
      [id],
    ),
  ])

  return {
    cliente,
    stats: stats ?? { compras: 0, gastado: 0, primera: null, ultima: null, ahorro: 0, dias_sin_venir: null },
    favoritos,
    cupones,
    ventas,
  }
}

/** Productos que se pueden dar de premio y la plantilla del mensaje de WhatsApp. */
export async function datosPremio(): Promise<{ productos: ProductoPremio[]; plantilla: string | null }> {
  const [productos, cfg] = await Promise.all([
    q<ProductoPremio>(
      `select id, nombre, categoria, precio_doble, precio_triple from productos where activo order by categoria, nombre`,
    ),
    q1<{ mensaje: string | null }>('select mensaje from fidelidad_config where id = 1'),
  ])
  return { productos, plantilla: cfg?.mensaje ?? null }
}
