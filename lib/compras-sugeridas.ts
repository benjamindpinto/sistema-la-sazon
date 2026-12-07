import type { DatosFormCompra } from '@/components/Compras'

type Insumo = DatosFormCompra['insumos'][number]

/** Días que tiene que cubrir una compra: hasta la próxima entrega más un margen. */
export const DIAS_A_CUBRIR = 7

/** Lo que hay más lo que ya se pidió y todavía no llegó. */
export function disponible(i: Insumo) {
  return i.stock_actual + i.en_camino
}

export function diasDeStock(i: Insumo): number | null {
  return i.consumo_diario > 0 ? disponible(i) / i.consumo_diario : null
}

/** Conviene reponer si quedó cerca del mínimo o no alcanza para 3 días de ventas. */
export function hayQueReponer(i: Insumo) {
  const dias = diasDeStock(i)
  return disponible(i) <= i.stock_minimo * 1.2 || (dias != null && dias < 3)
}

/** Cuánto pedir, en unidades de compra (kg, docena…), para cubrir una semana o el doble del mínimo. */
export function cantidadSugerida(i: Insumo): number {
  const objetivo = Math.max(i.stock_minimo * 2, i.consumo_diario * DIAS_A_CUBRIR)
  const falta = Math.max(0, objetivo - disponible(i)) / (i.equivalencia || 1)
  const cant = ['kg', 'litro'].includes(i.unidad_compra) ? Math.ceil(falta * 2) / 2 : Math.ceil(falta)
  return Math.max(cant, ['kg', 'litro'].includes(i.unidad_compra) ? 0.5 : 1)
}

export type ItemPlan = { insumo: Insumo; cantidad: number; precio: number; dias: number | null }
export type GrupoPlan = { proveedor: DatosFormCompra['proveedores'][number] | null; items: ItemPlan[]; total: number }

/**
 * Qué comprar y a quién: cada insumo va al proveedor con el último precio más barato.
 * Los que no tienen precio de ningún proveedor quedan en "Sin proveedor".
 */
export function planDeCompras(form: DatosFormCompra): GrupoPlan[] {
  const grupos = new Map<string, GrupoPlan>()
  for (const i of form.insumos.filter(hayQueReponer)) {
    const ofertas = form.precios.filter(p => p.insumo_id === i.id).sort((a, b) => a.precio - b.precio)
    const mejor = ofertas[0]
    const clave = mejor?.proveedor_id ?? '-'
    const g = grupos.get(clave) ?? {
      proveedor: mejor ? form.proveedores.find(p => p.id === mejor.proveedor_id) ?? null : null,
      items: [],
      total: 0,
    }
    const cantidad = cantidadSugerida(i)
    const precio = mejor?.precio ?? Math.round(i.costo_unitario * i.equivalencia)
    g.items.push({ insumo: i, cantidad, precio, dias: diasDeStock(i) })
    g.total += cantidad * precio
    grupos.set(clave, g)
  }
  return [...grupos.values()].sort((a, b) => (a.proveedor ? 0 : 1) - (b.proveedor ? 0 : 1) || b.total - a.total)
}
