import 'server-only'
import { cache } from 'react'
import { q1 } from '@/lib/db'
import type { Horarios, ModoCarta } from '@/lib/horario'

export type ConfigLocal = {
  nombre: string
  whatsapp: string | null
  direccion: string | null
  mesas: number
  carta_modo: ModoCarta
  horarios: Horarios
  mensaje_cerrado: string | null
  /** Secciones del panel apagadas desde Configuración (ver lib/secciones) */
  secciones_off: string[]
}

const POR_DEFECTO: ConfigLocal = {
  nombre: 'La Sazón', whatsapp: null, direccion: null, mesas: 12, carta_modo: 'abierta', horarios: {}, mensaje_cerrado: null, secciones_off: [],
}

/** Datos del local (una lectura por request). */
export const getConfigLocal = cache(async (): Promise<ConfigLocal> => {
  const r = await q1<ConfigLocal>(
    `select nombre, whatsapp, direccion, mesas, carta_modo, horarios, mensaje_cerrado, secciones_off from config_local where id = 1`,
  )
  return r ? { ...r, mesas: Number(r.mesas) } : POR_DEFECTO
})

/** WhatsApp del local para recibir pedidos: el del panel, o el de la variable de entorno como respaldo. */
export function whatsappLocal(cfg: ConfigLocal): string {
  return (cfg.whatsapp || process.env.WHATSAPP_LOCAL || '').replace(/\D/g, '')
}
