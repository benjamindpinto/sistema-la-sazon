/** Secciones del panel que se pueden apagar desde Configuración (sin dependencias de servidor). */

export const SECCIONES_APAGABLES = [
  { id: 'reportes', href: '/reportes', label: 'Reporte semanal' },
  { id: 'caja', href: '/caja', label: 'Caja' },
  { id: 'cocina', href: '/cocina', label: 'Pantalla de cocina' },
  { id: 'stock', href: '/stock', label: 'Stock' },
  { id: 'compras', href: '/compras', label: 'Compras' },
  { id: 'proveedores', href: '/proveedores', label: 'Proveedores' },
  { id: 'clientes', href: '/clientes', label: 'Clientes' },
  { id: 'fidelizacion', href: '/fidelizacion', label: 'Fidelización' },
] as const

export type SeccionId = (typeof SECCIONES_APAGABLES)[number]['id']

export function esSeccionApagable(v: unknown): v is SeccionId {
  return SECCIONES_APAGABLES.some(s => s.id === v)
}

/** La sección apagada a la que pertenece la ruta, o null si se puede usar. */
export function seccionApagada(path: string, apagadas: readonly string[]) {
  return SECCIONES_APAGABLES.find(s => apagadas.includes(s.id) && (path === s.href || path.startsWith(s.href + '/'))) ?? null
}
