import 'server-only'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import type { Rol } from '@/lib/permisos'

// En producción SESSION_SECRET es obligatorio: sin él cualquiera podría firmar una sesión válida
// con la clave de desarrollo. Se lee recién al usarlo (no al compilar).
let encodedKey: Uint8Array | null = null
function claveSesion(): Uint8Array {
  if (encodedKey) return encodedKey
  const secreto = process.env.SESSION_SECRET
  if (!secreto && process.env.NODE_ENV === 'production') {
    throw new Error('Falta SESSION_SECRET en las variables de entorno')
  }
  encodedKey = new TextEncoder().encode(secreto || 'dev-la-sazon-session-secret-solo-local')
  return encodedKey
}

export interface SessionPayload {
  userId: string
  usuario: string
  rol: Rol
  /** usuarios.sesion_version al iniciar sesión: si cambia, la sesión deja de valer */
  v: number
  [key: string]: unknown
}

export async function encrypt(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(claveSesion())
}

export async function decrypt(session: string | undefined = '') {
  try {
    const { payload } = await jwtVerify(session, claveSesion(), {
      algorithms: ['HS256'],
    })
    return payload as SessionPayload
  } catch {
    return null
  }
}

export async function createSession(userId: string, usuario: string, rol: Rol, v: number) {
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
  const session = await encrypt({ userId, usuario, rol, v })
  const cookieStore = await cookies()

  cookieStore.set('session', session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    expires: expiresAt,
    sameSite: 'lax',
    path: '/',
  })
}

export async function deleteSession() {
  const cookieStore = await cookies()
  cookieStore.delete('session')
}
