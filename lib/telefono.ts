/**
 * WhatsApp en un único formato: +549 + 10 dígitos (Argentina).
 * Es la misma regla que normalizar_telefono() en la base: si cambia una, cambiar la otra.
 * Acepta 3815123456, 0381 15 5123456, +54 9 381 512-3456, 5493815123456...
 */
export function normalizarTelefono(texto: string | null | undefined): string | null {
  let d = String(texto ?? '').replace(/\D/g, '')
  if (!d) return null
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('549') && d.length === 13) d = d.slice(3)
  else if (d.startsWith('54') && d.length === 12) d = d.slice(2)
  else if (d.startsWith('0')) d = d.slice(1)
  if (d.length === 12) {
    if (d.slice(2, 4) === '15') d = d.slice(0, 2) + d.slice(4)
    else if (d.slice(3, 5) === '15') d = d.slice(0, 3) + d.slice(5)
    else if (d.slice(4, 6) === '15') d = d.slice(0, 4) + d.slice(6)
  }
  if (d.length === 10) return `+549${d}`
  return `+${d}`
}

/** true si parece un celular argentino completo (código de área + número). */
export function telefonoValido(texto: string | null | undefined): boolean {
  const n = normalizarTelefono(texto)
  return n != null && /^\+549\d{10}$/.test(n)
}
