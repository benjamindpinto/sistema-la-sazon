'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { corregirVenta } from '@/app/actions/ventas'
import { CANALES, MEDIOS_PAGO } from '@/lib/catalogo'

/** Corrige medio de pago, canal, dirección y notas de una venta (no los productos). */
export default function CorregirVenta({
  venta,
}: {
  venta: { id: string; medio_pago: string; canal: string; modalidad: string; direccion_entrega: string | null; notas: string | null }
}) {
  const router = useRouter()
  const [abierto, setAbierto] = useState(false)
  const [f, setF] = useState({
    medio_pago: venta.medio_pago,
    canal: venta.canal,
    direccion_entrega: venta.direccion_entrega ?? '',
    notas: venta.notas ?? '',
  })
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [pendiente, start] = useTransition()

  if (!abierto) {
    return (
      <div className="pt-2 space-y-1">
        {msg && <p className={`text-xs ${msg.tipo === 'ok' ? 'text-[var(--ok)]' : 'text-[var(--danger)]'}`}>{msg.texto}</p>}
        <button type="button" className="text-xs link" onClick={() => { setMsg(null); setAbierto(true) }}>Corregir pago, canal o notas</button>
      </div>
    )
  }

  return (
    <div className="mt-2 rounded-lg border border-[var(--paper-line)] p-3 space-y-2 text-sm">
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="label">Pago</span>
          <select className="input input-sm" value={f.medio_pago} onChange={e => setF({ ...f, medio_pago: e.target.value })}>
            {Object.entries(MEDIOS_PAGO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Canal</span>
          <select className="input input-sm" value={f.canal} onChange={e => setF({ ...f, canal: e.target.value })}>
            {Object.entries(CANALES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      {venta.modalidad === 'delivery' && (
        <input className="input input-sm" placeholder="Dirección" value={f.direccion_entrega} onChange={e => setF({ ...f, direccion_entrega: e.target.value })} />
      )}
      <input className="input input-sm" placeholder="Notas" value={f.notas} onChange={e => setF({ ...f, notas: e.target.value })} />
      <p className="text-[11px] text-[var(--ink-soft)]">Para cambiar productos, cancelá la venta y cargala de nuevo.</p>
      {msg?.tipo === 'error' && <p className="text-xs text-[var(--danger)]">{msg.texto}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pendiente}
          className="btn btn-sm btn-primary"
          onClick={() => start(async () => {
            const r = await corregirVenta(venta.id, f)
            if (r.error) { setMsg({ tipo: 'error', texto: r.error }); return }
            setMsg({ tipo: 'ok', texto: r.aviso ?? 'Venta corregida.' })
            setAbierto(false)
            router.refresh()
          })}
        >
          {pendiente ? 'Guardando…' : 'Guardar'}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
    </div>
  )
}
