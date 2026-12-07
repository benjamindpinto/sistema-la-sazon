import { NextRequest, NextResponse } from 'next/server'
import { decrypt } from '@/lib/session'
import { cookies } from 'next/headers'
import { esRol, inicioDe, puedeEntrar } from '@/lib/permisos'

const publicRoutes = ['/login', '/carta']

export default async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname
  const isPublicRoute = publicRoutes.includes(path)

  // /login?salir=1: la sesión dejó de valer (rol cambiado, usuario desactivado): se borra la cookie
  if (path === '/login' && req.nextUrl.searchParams.has('salir')) {
    const res = NextResponse.next()
    res.cookies.delete('session')
    return res
  }

  const cookie = (await cookies()).get('session')?.value
  const session = await decrypt(cookie)
  // Sesiones viejas sin rol: que vuelvan a entrar
  const rol = esRol(session?.rol) ? session.rol : null

  if (!isPublicRoute && (!session?.userId || !rol)) {
    return NextResponse.redirect(new URL(session?.userId ? '/login?salir=1' : '/login', req.nextUrl))
  }

  // Solo el login redirige al panel si ya hay sesión; la carta queda abierta al cliente
  if (path === '/login' && session?.userId && rol) {
    return NextResponse.redirect(new URL(inicioDe(rol), req.nextUrl))
  }

  // Cada rol entra sólo a sus secciones (las acciones del servidor se validan aparte)
  if (!isPublicRoute && rol && !puedeEntrar(rol, path)) {
    return NextResponse.redirect(new URL(inicioDe(rol), req.nextUrl))
  }

  // El layout del panel necesita la ruta para saber si la sección está apagada en Configuración.
  const headers = new Headers(req.headers)
  headers.set('x-ruta', path)
  return NextResponse.next({ request: { headers } })
}

export const config = {
  // No pasar por auth archivos estáticos de /public
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)'],
}
