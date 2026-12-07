'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireRol } from '@/lib/dal'
import { mensajeError, q, q1 } from '@/lib/db'

function monto(v: FormDataEntryValue | null): number | null {
  // Acepta "15.000", "15000", "1500,50" y "1500.5"
  let s = String(v ?? '').trim().replace(/[$\s]/g, '')
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}

function volver(extra = ''): never {
  revalidatePath('/', 'layout')
  redirect(`/caja${extra}`)
}

export async function abrirCaja(formData: FormData): Promise<void> {
  const { userId } = await requireRol('dueno', 'cajero')
  const fondo = monto(formData.get('fondo')) ?? 0
  try {
    await q(`insert into cajas (abierta_por, fondo_inicial) values ((select id from usuarios where id::text = $1), $2)`, [userId, fondo])
  } catch (err) {
    const code = (err as { code?: string })?.code
    volver(`?error=${encodeURIComponent(code === '23505' ? 'Ya hay una caja abierta.' : mensajeError(err))}`)
  }
  volver('?ok=abierta')
}

export async function movimientoCaja(formData: FormData): Promise<void> {
  const { userId } = await requireRol('dueno', 'cajero')
  const tipo = String(formData.get('tipo'))
  const m = monto(formData.get('monto'))
  const motivo = String(formData.get('motivo') ?? '').trim().slice(0, 200)
  if (tipo !== 'ingreso' && tipo !== 'egreso') volver(`?error=${encodeURIComponent('Movimiento inválido.')}`)
  if (!m || m <= 0) volver(`?error=${encodeURIComponent('Cargá un monto mayor a 0.')}`)
  if (!motivo) volver(`?error=${encodeURIComponent('Escribí el motivo (ej. pago al verdulero).')}`)
  const caja = await q1<{ id: string }>(`select id from cajas where cerrada_en is null`)
  if (!caja) volver(`?error=${encodeURIComponent('No hay una caja abierta.')}`)
  await q(
    `insert into caja_movimientos (caja_id, tipo, monto, motivo, usuario) values ($1, $2, $3, $4, (select id from usuarios where id::text = $5))`,
    [caja.id, tipo, m, motivo, userId],
  )
  volver()
}

export async function borrarMovimientoCaja(formData: FormData): Promise<void> {
  await requireRol('dueno', 'cajero')
  const id = String(formData.get('id') ?? '')
  // Sólo se puede borrar mientras la caja sigue abierta
  await q(
    `delete from caja_movimientos m using cajas c
      where m.id = $1 and c.id = m.caja_id and c.cerrada_en is null`,
    [id],
  )
  volver()
}

export async function cerrarCaja(formData: FormData): Promise<void> {
  const { userId } = await requireRol('dueno', 'cajero')
  const id = String(formData.get('caja_id') ?? '')
  const contado = monto(formData.get('contado'))
  if (contado == null) volver(`?error=${encodeURIComponent('Cargá el efectivo que contaste en la caja.')}`)
  try {
    await q(`select cerrar_caja($1, $2, (select id from usuarios where id::text = $3), $4)`, [id, contado, userId, String(formData.get('notas') ?? '')])
  } catch (err) {
    volver(`?error=${encodeURIComponent(mensajeError(err, 'No se pudo cerrar la caja.'))}`)
  }
  volver(`?ver=${id}`)
}

/**
 * Reabre la última caja cerrada (por ejemplo, si se cerró antes de tiempo o se contó mal).
 * Sólo el dueño, sólo la última y sólo si no hay otra abierta. Borra la foto del cierre:
 * al volver a cerrarla se recalcula todo.
 */
export async function reabrirCaja(formData: FormData): Promise<void> {
  await requireRol('dueno')
  const id = String(formData.get('caja_id') ?? '')
  try {
    const r = await q(
      `update cajas set cerrada_en = null, cerrada_por = null, efectivo_esperado = null, efectivo_contado = null,
              diferencia = null, resumen = null
        where id::text = $1 and cerrada_en is not null
          and id = (select id from cajas order by abierta_en desc limit 1)
          and not exists (select 1 from cajas where cerrada_en is null)
        returning id`,
      [id],
    )
    if (!r.length) volver(`?ver=${id}&error=${encodeURIComponent('Sólo se puede reabrir la última caja, y sin otra abierta.')}`)
  } catch (err) {
    volver(`?ver=${id}&error=${encodeURIComponent(mensajeError(err, 'No se pudo reabrir la caja.'))}`)
  }
  volver('?ok=reabierta')
}
