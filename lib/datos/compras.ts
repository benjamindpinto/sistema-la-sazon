import 'server-only'
import type { CompraFila, DatosFormCompra } from '@/components/Compras'
import { q } from '@/lib/db'
import { medianocheAR } from '@/lib/periodo'

function esNoPagada(c: { estado: string; pagada: boolean }) {
  return c.estado !== 'cancelada' && !c.pagada
}

export async function listarCompras(): Promise<CompraFila[]> {
  const filas = await q<CompraFila & { items: CompraFila['items'] | null }>(
    `select c.id, c.numero, c.estado, c.pagada, c.total, c.notas, c.comprobante, c.medio_pago,
            c.pedida_en, c.recibida_en,
            extract(epoch from (now() - c.pedida_en)) / 3600 as horas,
            pr.id as proveedor_id, pr.nombre as proveedor, pr.telefono as proveedor_telefono,
            pr.contacto as proveedor_contacto, pr.demora_prometida_horas,
            coalesce((
              select json_agg(json_build_object(
                'id', ci.id,
                'insumo_id', ci.insumo_id,
                'nombre', i.nombre,
                'unidad', i.unidad,
                'unidad_compra', i.unidad_compra,
                'equivalencia', i.equivalencia,
                'cantidad_pedida', ci.cantidad_pedida,
                'cantidad_recibida', ci.cantidad_recibida,
                'precio', ci.precio_unitario
              ) order by i.nombre)
              from compra_items ci
              join insumos i on i.id = ci.insumo_id
              where ci.compra_id = c.id
            ), '[]'::json) as items
       from compras c
       join proveedores pr on pr.id = c.proveedor_id
      order by c.pedida_en desc
      limit 400`,
  )
  return filas.map(f => ({ ...f, items: f.items ?? [] }))
}

export async function filtrarCompras(filtro?: string): Promise<CompraFila[]> {
  const todas = await listarCompras()
  if (filtro === 'no_pagado' || filtro === 'sin_pagar') return todas.filter(esNoPagada)
  return todas
}

export async function getComprasKpis() {
  const todas = await listarCompras()
  const pedidas = todas.filter(c => c.estado === 'pedida')
  const sinPagar = todas.filter(esNoPagada)
  const atrasadas = pedidas.filter(c => c.demora_prometida_horas != null && c.horas > c.demora_prometida_horas)
  const mes = medianocheAR(0)
  mes.setDate(1)
  const gastado = todas
    .filter(c => c.estado === 'recibida' && c.recibida_en && new Date(c.recibida_en) >= mes)
    .reduce((a, c) => a + c.total, 0)
  return {
    gastado_mes: gastado,
    por_recibir: pedidas.length,
    por_recibir_monto: pedidas.reduce((a, c) => a + c.total, 0),
    atrasadas: atrasadas.length,
    no_pagado: sinPagar.length,
    deuda: sinPagar.reduce((a, c) => a + c.total, 0),
    proveedores_deuda: new Set(sinPagar.map(c => c.proveedor_id)).size,
  }
}

export async function getComprasProveedor(proveedorId: string) {
  const todas = await listarCompras()
  return todas.filter(c => c.proveedor_id === proveedorId)
}

export async function getDatosFormCompra(): Promise<DatosFormCompra> {
  const [proveedores, insumos, precios] = await Promise.all([
    q<DatosFormCompra['proveedores'][number]>(
      `select id, nombre, telefono, contacto, dias_entrega, demora_prometida_horas, pedido_minimo, condicion_pago
         from proveedores where activo order by nombre`,
    ),
    q<DatosFormCompra['insumos'][number]>(
      `select i.id, i.nombre, i.categoria, i.unidad, i.unidad_compra, i.equivalencia,
              i.stock_actual, i.stock_minimo, i.costo_unitario,
              coalesce((
                select sum(ci.cantidad_pedida * i.equivalencia)
                  from compra_items ci join compras c on c.id = ci.compra_id
                 where ci.insumo_id = i.id and c.estado = 'pedida'
              ), 0) as en_camino,
              coalesce((
                select sum(-m.cantidad) / 30.0 from movimientos_stock m
                 where m.insumo_id = i.id and m.tipo = 'venta'
                   and m.creado_en >= now() - interval '30 days'
              ), 0) as consumo_diario
         from insumos i
        where i.activo
        order by i.nombre`,
    ),
    q<DatosFormCompra['precios'][number]>(
      `select distinct on (pp.proveedor_id, pp.insumo_id)
              pp.proveedor_id, pp.insumo_id, pp.precio, pp.fecha::text as fecha
         from precios_proveedor pp
        order by pp.proveedor_id, pp.insumo_id, pp.fecha desc, pp.creado_en desc`,
    ),
  ])
  return { proveedores, insumos, precios }
}
