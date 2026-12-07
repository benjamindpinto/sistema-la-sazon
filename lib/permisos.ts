/** Roles del panel y a qué secciones entra cada uno. Sin dependencias de servidor (lo usa también el menú). */

export type Rol = 'dueno' | 'cajero' | 'cocina'

export const ROLES: Record<Rol, { label: string; descripcion: string }> = {
  dueno: { label: 'Dueño', descripcion: 'Todo: costos, compras, reportes, menú y configuración.' },
  cajero: { label: 'Cajero', descripcion: 'Ventas, caja, clientes y pantalla de cocina. No ve costos ni compras.' },
  cocina: { label: 'Cocina', descripcion: 'Sólo la pantalla de cocina.' },
}

export function esRol(v: unknown): v is Rol {
  return v === 'dueno' || v === 'cajero' || v === 'cocina'
}

/** Prefijos de ruta permitidos por rol ('*' = todo). */
const ACCESO: Record<Rol, string[]> = {
  dueno: ['*'],
  cajero: ['/ventas', '/caja', '/cocina', '/clientes'],
  cocina: ['/cocina'],
}

export function puedeEntrar(rol: Rol, path: string): boolean {
  const permitidos = ACCESO[rol]
  if (permitidos.includes('*')) return true
  return permitidos.some(p => path === p || path.startsWith(p + '/'))
}

/** Pantalla de inicio de cada rol. */
export function inicioDe(rol: Rol): string {
  return rol === 'dueno' ? '/' : rol === 'cajero' ? '/ventas/nueva' : '/cocina'
}
