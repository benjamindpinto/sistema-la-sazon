import 'server-only'
import type { VentaFila } from '@/components/ListaVentas'
import { q, q1 } from '@/lib/db'
import { rangoPeriodo, type Periodo } from '@/lib/periodo'

const PAGADAS = ['en_preparacion', 'en_camino', 'entregado']
const CURSO = ['pendiente', 'en_preparacion', 'en_camino']

export async function listarVentas(opts: {
  estado?: string
  q?: string
  periodo?: Periodo
  soloCurso?: boolean
  soloPagadas?: boolean
}): Promise<VentaFila[]> {
  const where: string[] = ['true']
  const params: unknown[] = []

  if (opts.soloCurso) {
    params.push(CURSO)
    where.push(`p.estado = any($${params.length}::text[])`)
  }
  if (opts.soloPagadas) {
    params.push(PAGADAS)
    where.push(`p.estado = any($${params.length}::text[])`)
  }
  if (opts.periodo) {
    params.push(rangoPeriodo(opts.periodo).inicio.toISOString())
    where.push(`p.creado_en >= $${params.length}::timestamptz`)
  }
  if (opts.estado === 'cocina') {
    where.push(`p.estado = 'en_preparacion'`)
  } else if (opts.estado) {
    params.push(opts.estado)
    where.push(`p.estado = $${params.length}`)
  }
  if (opts.q?.trim()) {
    params.push(`%${opts.q.trim()}%`)
    const i = params.length
    where.push(`(
      coalesce(c.nombre, '') ilike $${i}
      or coalesce(c.telefono, '') ilike $${i}
      or p.numero::text ilike $${i}
      or exists (
        select 1 from pedido_items pi
        join productos pr on pr.id = pi.producto_id
        where pi.pedido_id = p.id and pr.nombre ilike $${i}
      )
    )`)
  }

  const filas = await q<VentaFila & { items: VentaFila['items'] | null }>(
    `select p.id, p.numero, p.estado, p.canal, p.modalidad, p.medio_pago,
            p.subtotal, p.descuento, p.total, p.notas, p.direccion_entrega, p.creado_en,
            c.id as cliente_id, c.nombre as cliente_nombre, c.telefono as cliente_telefono,
            cu.codigo as cupon_codigo,
            p.mesa,
            coalesce((select sum(pi.costo_unitario * pi.cantidad) from pedido_items pi where pi.pedido_id = p.id), 0) as costo,
            coalesce((
              select json_agg(json_build_object(
                'nombre', pr.nombre,
                'categoria', pr.categoria,
                'tamano', pi.tamano,
                'cantidad', pi.cantidad,
                'precio', pi.precio_unitario,
                'regalo', pi.es_regalo
              ) order by pi.id)
              from pedido_items pi
              join productos pr on pr.id = pi.producto_id
              where pi.pedido_id = p.id
            ), '[]'::json) as items
       from pedidos p
       left join clientes c on c.id = p.cliente_id
       left join cupones cu on cu.id = p.cupon_id
      where ${where.join(' and ')}
      order by p.creado_en desc`,
    params,
  )
  return filas.map(f => ({ ...f, items: f.items ?? [] }))
}

export function resumenVentas(ventas: VentaFila[]) {
  const validas = ventas.filter(v => v.estado !== 'cancelado')
  return {
    cantidad: ventas.length,
    validas: validas.length,
    ingresos: validas.reduce((a, v) => a + v.total, 0),
    descuentos: validas.reduce((a, v) => a + v.descuento, 0),
  }
}

export type ResumenMesa = {
  mesa: number
  pedidos: VentaFila[]
  total: number
  abiertos: number
  ultimo: string
}

export async function resumenMesas(): Promise<ResumenMesa[]> {
  const ventas = await listarVentas({ periodo: 'hoy' })
  const map = new Map<number, VentaFila[]>()
  for (const v of ventas) {
    if (v.mesa == null || v.estado === 'cancelado') continue
    const list = map.get(v.mesa) ?? []
    list.push(v)
    map.set(v.mesa, list)
  }
  return [...map.entries()]
    .map(([mesa, pedidos]) => {
      const ordenados = [...pedidos].sort((a, b) => new Date(a.creado_en).getTime() - new Date(b.creado_en).getTime())
      return {
        mesa,
        pedidos: ordenados,
        total: ordenados.reduce((a, p) => a + Number(p.total), 0),
        abiertos: ordenados.filter(p => p.estado !== 'entregado').length,
        ultimo: ordenados.at(-1)?.creado_en ?? '',
      }
    })
    .sort((a, b) => a.mesa - b.mesa)
}

export async function datosCaja() {
  const [productos, config] = await Promise.all([
    q<{
      id: string
      categoria: string
      nombre: string
      descripcion: string | null
      precio_simple: number
      precio_doble: number | null
      precio_triple: number | null
    }>(
      `select id, categoria, nombre, descripcion, precio_simple, precio_doble, precio_triple
         from productos where activo
        order by nombre`,
    ),
    q1<{ activo: boolean; compras_necesarias: number; mensaje: string | null }>(
      `select activo, compras_necesarias, mensaje from fidelidad_config where id = 1`,
    ),
  ])
  return {
    productos,
    fidelidad: {
      activo: config?.activo ?? false,
      compras_necesarias: config?.compras_necesarias ?? 5,
      mensaje: config?.mensaje ?? null,
    },
  }
}

/** Lo que ve el cliente en la carta pública sobre su mesa: sin costos, notas ni datos de clientes. */
export interface PedidoMesaCarta {
  id: string
  numero: number
  estado: string
  creado_en: string
  total: number
  items: { nombre: string; categoria: string; tamano: string; cantidad: number }[]
}

export async function historialMesaCarta(mesa: number): Promise<PedidoMesaCarta[]> {
  const { inicio } = rangoPeriodo('hoy')
  return q<PedidoMesaCarta>(
    `select p.id, p.numero, p.estado, p.creado_en, p.total,
            coalesce((
              select json_agg(json_build_object(
                'nombre', pr.nombre, 'categoria', pr.categoria, 'tamano', pi.tamano, 'cantidad', pi.cantidad
              ) order by pi.id)
              from pedido_items pi join productos pr on pr.id = pi.producto_id
              where pi.pedido_id = p.id
            ), '[]'::json) as items
       from pedidos p
      where p.mesa = $1 and p.creado_en >= $2 and p.estado <> 'cancelado'
      order by p.creado_en`,
    [mesa, inicio.toISOString()],
  )
}
