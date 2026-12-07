/** Nombre de usuario del panel: minúsculas, 3 a 30 caracteres (letras, números, punto, guion y guion bajo). */
export const USUARIO_RE = /^[a-z0-9._-]{3,30}$/
export const USUARIO_AYUDA = 'Entre 3 y 30 caracteres: letras, números, punto, guion o guion bajo, sin espacios.'

export function normalizarUsuario(v: unknown): string {
  return String(v ?? '').trim().toLowerCase()
}
