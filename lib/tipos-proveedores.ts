export type PrecioComparar = {
  proveedor_id: string
  proveedor: string
  insumo_id: string
  insumo: string
  categoria: string
  unidad_compra: string
  precio: number
  fecha: string
  viejo: boolean
}

export type PrecioFicha = {
  insumo_id: string
  insumo: string
  unidad_compra: string
  precio: number
  fecha: string
  origen: string
  anterior: number | null
  minimo: number | null
  proveedor_minimo: string | null
}
