'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRol } from '@/lib/dal'
import { mensajeError, q } from '@/lib/db'
import { normalizarHorarios } from '@/lib/horario'
import { normalizarTelefono, telefonoValido } from '@/lib/telefono'
import { MAX_MESAS } from '@/lib/mesa'
import { SECCIONES_APAGABLES } from '@/lib/secciones'

function volver(extra: string): never {
  revalidatePath('/', 'layout')
  redirect(`/configuracion${extra}`)
}

function error(msg: string): never {
  volver(`?error=${encodeURIComponent(msg)}`)
}

export async function guardarConfigLocal(formData: FormData): Promise<void> {
  await requireRol('dueno')
  const texto = (k: string, max: number) => String(formData.get(k) ?? '').trim().slice(0, max)

  const nombre = texto('nombre', 60)
  if (!nombre) error('Cargá el nombre del local.')

  const waRaw = texto('whatsapp', 30)
  let whatsapp: string | null = null
  if (waRaw) {
    if (!telefonoValido(waRaw)) error('El WhatsApp tiene que tener código de área (ej. 381 512 3456).')
    whatsapp = (normalizarTelefono(waRaw) ?? '').replace(/\D/g, '')
  }

  const mesas = Number(texto('mesas', 3))
  if (!Number.isInteger(mesas) || mesas < 0 || mesas > MAX_MESAS) error(`Las mesas tienen que ser entre 0 y ${MAX_MESAS}.`)

  const modo = texto('carta_modo', 10)
  if (!['abierta', 'horario', 'cerrada'].includes(modo)) error('Elegí cuándo toma pedidos la carta.')

  const crudo: Record<string, { abre: string; cierra: string }[]> = {}
  for (let d = 0; d < 7; d++) {
    crudo[String(d)] = [1, 2].map(t => ({ abre: texto(`d${d}_abre${t}`, 5), cierra: texto(`d${d}_cierra${t}`, 5) }))
  }
  const h = normalizarHorarios(crudo)
  if ('error' in h) error(h.error)
  if (modo === 'horario' && !Object.keys(h.horarios).length) error('Para usar horarios cargá al menos un día.')

  // Checkbox marcado = sección activa; las desmarcadas se guardan como apagadas.
  const seccionesOff = SECCIONES_APAGABLES.filter(s => formData.get(`seccion_${s.id}`) !== '1').map(s => s.id)

  try {
    await q(
      `update config_local
          set nombre = $1, whatsapp = $2, direccion = nullif($3, ''), mesas = $4, carta_modo = $5,
              horarios = $6::jsonb, mensaje_cerrado = nullif($7, ''), secciones_off = $8::text[], actualizado_en = now()
        where id = 1`,
      [nombre, whatsapp, texto('direccion', 200), mesas, modo, JSON.stringify(h.horarios), texto('mensaje_cerrado', 200), seccionesOff],
    )
  } catch (e) {
    error(mensajeError(e))
  }
  volver('?ok=1')
}
