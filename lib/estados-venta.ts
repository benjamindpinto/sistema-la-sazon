/** Flujo de estados de una venta: pendiente → cocina → (delivery) → entregado. */
export function siguienteEstado(estado: string, modalidad: string): string | null {
  if (estado === 'pendiente') return 'en_preparacion'
  if (estado === 'en_preparacion') return modalidad === 'delivery' ? 'en_camino' : 'entregado'
  if (estado === 'en_camino') return 'entregado'
  return null
}

export function labelAvanzar(estado: string, modalidad: string): string | null {
  const n = siguienteEstado(estado, modalidad)
  if (!n) return null
  if (estado === 'pendiente') return 'A cocina'
  if (n === 'en_camino') return 'Sale a delivery'
  if (n === 'entregado') return 'Entregar'
  return null
}

export const COLUMNAS_COLA = [
  { id: 'pendiente', label: 'Pendiente', estados: ['pendiente'] },
  { id: 'cocina', label: 'Cocina', estados: ['en_preparacion'] },
  { id: 'en_camino', label: 'Delivery', estados: ['en_camino'] },
] as const
