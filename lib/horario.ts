/** Horarios de atención de la carta online. Sin dependencias de servidor: se usa en el panel y en la carta. */

export type Turno = { abre: string; cierra: string }
/** 0 = domingo … 6 = sábado (como Date.getDay) */
export type Horarios = Record<string, Turno[]>
export type ModoCarta = 'abierta' | 'horario' | 'cerrada'

export const NOMBRES_DIA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
/** Orden para mostrar: lunes primero */
export const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0]

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/

export function horaValida(h: unknown): h is string {
  return typeof h === 'string' && HORA.test(h)
}

function aMin(h: string) {
  const [hh, mm] = h.split(':').map(Number)
  return hh * 60 + mm
}

/** Día de la semana y minuto del día en Argentina para un instante dado. */
export function ahoraAR(d: Date = new Date()): { dia: number; min: number } {
  const ar = new Date(d.getTime() - 3 * 3600_000) // Argentina no tiene horario de verano (UTC-3)
  return { dia: ar.getUTCDay(), min: ar.getUTCHours() * 60 + ar.getUTCMinutes() }
}

/** ¿El minuto `min` del día `dia` cae dentro de algún turno (incluidos los que vienen del día anterior)? */
export function dentroDeHorario(h: Horarios, dia: number, min: number): boolean {
  for (const t of h[String(dia)] ?? []) {
    const a = aMin(t.abre)
    const c = aMin(t.cierra)
    if (c > a ? min >= a && min < c : min >= a) return true
  }
  const ayer = (dia + 6) % 7
  for (const t of h[String(ayer)] ?? []) {
    const a = aMin(t.abre)
    const c = aMin(t.cierra)
    if (c <= a && min < c) return true
  }
  return false
}

/** Próxima apertura dentro de la semana, como texto ("hoy a las 19:30", "el viernes a las 20:00"). */
export function proximaApertura(h: Horarios, dia: number, min: number): string | null {
  for (let k = 0; k < 7; k++) {
    const d = (dia + k) % 7
    const turnos = [...(h[String(d)] ?? [])].sort((x, y) => aMin(x.abre) - aMin(y.abre))
    for (const t of turnos) {
      if (k === 0 && aMin(t.abre) <= min) continue
      const cuando = k === 0 ? 'hoy' : k === 1 ? 'mañana' : `el ${NOMBRES_DIA[d].toLowerCase()}`
      return `${cuando} a las ${t.abre}`
    }
  }
  return null
}

export type EstadoCarta = { abierta: boolean; mensaje: string | null }

export function estadoCarta(
  cfg: { carta_modo: ModoCarta; horarios: Horarios; mensaje_cerrado: string | null },
  ahora: Date = new Date(),
): EstadoCarta {
  if (cfg.carta_modo === 'abierta') return { abierta: true, mensaje: null }
  const extra = cfg.mensaje_cerrado?.trim() || null
  if (cfg.carta_modo === 'cerrada') return { abierta: false, mensaje: extra ?? 'Ahora no estamos tomando pedidos online.' }
  const { dia, min } = ahoraAR(ahora)
  if (dentroDeHorario(cfg.horarios, dia, min)) return { abierta: true, mensaje: null }
  const prox = proximaApertura(cfg.horarios, dia, min)
  return {
    abierta: false,
    mensaje: [prox ? `Estamos cerrados. Abrimos ${prox}.` : 'Estamos cerrados.', extra].filter(Boolean).join(' '),
  }
}

/** Limpia y valida lo que llega del formulario. Devuelve error legible si algo no cierra. */
export function normalizarHorarios(raw: unknown): { horarios: Horarios } | { error: string } {
  const out: Horarios = {}
  if (!raw || typeof raw !== 'object') return { horarios: out }
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[0-6]$/.test(k) || !Array.isArray(v)) continue
    const turnos: Turno[] = []
    for (const t of v.slice(0, 3)) {
      const abre = (t as Turno)?.abre
      const cierra = (t as Turno)?.cierra
      if (!abre && !cierra) continue
      if (!horaValida(abre) || !horaValida(cierra)) return { error: `Revisá el horario del ${NOMBRES_DIA[Number(k)].toLowerCase()} (formato 19:30).` }
      if (abre === cierra) return { error: `El ${NOMBRES_DIA[Number(k)].toLowerCase()} abre y cierra a la misma hora.` }
      turnos.push({ abre, cierra })
    }
    if (turnos.length) out[k] = turnos
  }
  return { horarios: out }
}

export function textoHorarios(h: Horarios): string[] {
  return ORDEN_DIAS.map(d => {
    const t = h[String(d)] ?? []
    return `${NOMBRES_DIA[d]}: ${t.length ? t.map(x => `${x.abre} a ${x.cierra}`).join(' y ') : 'cerrado'}`
  })
}
