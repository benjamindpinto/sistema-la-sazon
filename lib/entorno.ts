import 'server-only'

/** true si el panel está apuntando a una base de la Mac (Supabase local o PGlite), nunca en producción. */
export function esBaseLocal(): boolean {
  if (process.env.NODE_ENV === 'production') return false
  return /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL ?? '')
}

/**
 * Datos públicos para escuchar Supabase Realtime desde el navegador (URL del proyecto y
 * publishable key, que son públicas por diseño). Se leen en el servidor al pedir la página,
 * así el mismo build sirve para la base local y la oficial. Sin ellas no hay tiempo real.
 */
export function configTiempoReal(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  return url && key ? { url, key } : null
}
