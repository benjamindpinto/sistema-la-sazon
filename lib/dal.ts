import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { decrypt } from '@/lib/session'
import { q1 } from '@/lib/db'
import { esRol, inicioDe, type Rol } from '@/lib/permisos'

/**
 * Sesión del panel. El rol sale de la base (no sólo de la cookie): si el dueño
 * cambia el rol, la contraseña o desactiva al usuario, la sesión deja de valer.
 */
export const verifySession = cache(async () => {
  const cookie = (await cookies()).get('session')?.value
  const session = await decrypt(cookie)

  if (!session?.userId) {
    redirect('/login')
  }

  const u = await q1<{ usuario: string; nombre: string | null; rol: string; activo: boolean; sesion_version: number }>(
    'select usuario, nombre, rol, activo, sesion_version from usuarios where id::text = $1',
    [session.userId],
  )
  if (!u || !u.activo || !esRol(u.rol) || u.sesion_version !== session.v || u.rol !== session.rol) {
    redirect('/login?salir=1')
  }

  return { isAuth: true, userId: session.userId, usuario: u.usuario, nombre: u.nombre, rol: u.rol as Rol }
})

/**
 * Para server actions y páginas restringidas: exige uno de los roles.
 * Las páginas también las filtra el proxy; esto cubre las acciones (que se pueden
 * llamar desde cualquier página).
 */
export async function requireRol(...roles: Rol[]) {
  const s = await verifySession()
  if (!roles.includes(s.rol)) redirect(inicioDe(s.rol))
  return s
}

// Para Route Handlers: no redirige, devuelve null si no hay sesión.
export async function getSession() {
  const cookie = (await cookies()).get('session')?.value
  return decrypt(cookie)
}
