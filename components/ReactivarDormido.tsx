'use client'

import { useState, useTransition } from 'react'
import { darCuponManual } from '@/app/actions/clientes'
import { linkWhatsApp, pesos } from '@/lib/formato'

type Tipo = 'porcentaje' | 'monto'

function primerNombre(n: string | null) {
  return n ? ' ' + n.split(' ')[0] : ''
}

/** Texto del WhatsApp de reactivación, con o sin cupón. */
export function mensajeReactivacion(nombre: string | null, cupon?: { codigo: string; regalo: string; dias: number }) {
  if (!cupon) return `¡Hola${primerNombre(nombre)}! Te extrañamos en La Sazón. ¿Pedimos algo rico hoy?`
  return `¡Hola${primerNombre(nombre)}! Hace rato que no te vemos por La Sazón y te guardamos ${cupon.regalo} en tu próximo pedido. ` +
    `Decí el código ${cupon.codigo} al pedir (vale ${cupon.dias} días).`
}

/**
 * Acción sobre un cliente dormido: regalarle un cupón de descuento y dejar
 * armado el WhatsApp con el código. El envío lo hace la persona (abre WhatsApp).
 */
export default function ReactivarDormido({
  cliente,
}: {
  cliente: { id: string; nombre: string | null; telefono: string; cupon_codigo: string | null }
}) {
  const [abierto, setAbierto] = useState(false)
  const [tipo, setTipo] = useState<Tipo>('porcentaje')
  const [valor, setValor] = useState('15')
  const [dias, setDias] = useState('10')
  const [error, setError] = useState<string | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  const [pendiente, start] = useTransition()

  const soloAviso = linkWhatsApp(cliente.telefono, mensajeReactivacion(cliente.nombre))

  if (hecho) {
    return (
      <a href={hecho} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-ember shrink-0">
        Enviar WhatsApp
      </a>
    )
  }

  if (cliente.cupon_codigo) {
    return (
      <div className="flex items-center gap-2 shrink-0">
        <span className="chip chip-ok" title="Ya tiene un cupón de regalo vigente">{cliente.cupon_codigo}</span>
        {soloAviso && <a href={soloAviso} target="_blank" rel="noopener noreferrer" className="btn btn-sm">WhatsApp</a>}
      </div>
    )
  }

  if (!abierto) {
    return (
      <div className="flex items-center gap-2 shrink-0">
        <button type="button" className="btn btn-sm btn-ember" onClick={() => setAbierto(true)}>Regalar cupón</button>
        {soloAviso && <a href={soloAviso} target="_blank" rel="noopener noreferrer" className="btn btn-sm">WhatsApp</a>}
      </div>
    )
  }

  function crear() {
    setError(null)
    const v = Number(valor.replace(/\./g, '').replace(',', '.'))
    const d = Number(dias)
    start(async () => {
      const r = await darCuponManual(cliente.id, {
        tipo, valor: v, producto_id: null, tamano: null, vence_dias: d || null, nota: 'Reactivación de cliente dormido',
      })
      if (r.error || !r.codigo) { setError(r.error ?? 'No se pudo crear el cupón.'); return }
      const regalo = tipo === 'porcentaje' ? `un ${v}% de descuento` : `${pesos(v)} de descuento`
      const link = linkWhatsApp(cliente.telefono, mensajeReactivacion(cliente.nombre, { codigo: r.codigo, regalo, dias: d }))
      setHecho(link ?? '#')
    })
  }

  return (
    <div className="w-full basis-full mt-2 rounded-lg border border-[var(--line-soft)] p-2.5 space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select value={tipo} onChange={e => setTipo(e.target.value as Tipo)} className="input input-sm w-auto">
          <option value="porcentaje">% de descuento</option>
          <option value="monto">$ de descuento</option>
        </select>
        <input value={valor} onChange={e => setValor(e.target.value)} inputMode="decimal" className="input input-sm w-24" aria-label="Valor" />
        <span className="text-[var(--ink-soft)]">vence en</span>
        <input value={dias} onChange={e => setDias(e.target.value)} inputMode="numeric" className="input input-sm w-16" aria-label="Días" />
        <span className="text-[var(--ink-soft)]">días</span>
      </div>
      {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={pendiente} onClick={crear} className="btn btn-sm btn-ember">
          {pendiente ? 'Creando…' : 'Crear cupón'}
        </button>
        <button type="button" onClick={() => setAbierto(false)} className="btn btn-sm">Cancelar</button>
      </div>
    </div>
  )
}
