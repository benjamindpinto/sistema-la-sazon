'use client'

import { useEffect, useState } from 'react'
import { buscarClientes, type ClienteCaja } from '@/app/actions/ventas'
import { fecha } from '@/lib/formato'
import { describirPremio } from '@/lib/premios'

/**
 * Cliente de la venta dentro del formulario de la caja.
 * Busca por WhatsApp o nombre; al elegir uno muestra su avance al premio y sus cupones
 * disponibles para aplicarlos (input cupon_id). Si no existe, se crea al registrar.
 */
export default function ClienteCajaSelector({
  fidelidad,
  inicial = null,
}: {
  fidelidad: { activo: boolean; compras_necesarias: number }
  inicial?: ClienteCaja | null
}) {
  const [telefono, setTelefono] = useState(inicial?.telefono ?? '')
  const [nombre, setNombre] = useState(inicial?.nombre ?? '')
  const [resultados, setResultados] = useState<ClienteCaja[]>([])
  const [cliente, setCliente] = useState<ClienteCaja | null>(inicial)
  const [cuponId, setCuponId] = useState('')

  const texto = cliente ? '' : (telefono.trim().length >= 3 ? telefono : nombre).trim()

  useEffect(() => {
    if (texto.length < 3) return
    let vigente = true
    const t = setTimeout(async () => {
      const r = await buscarClientes(texto)
      if (vigente) setResultados(r)
    }, 250)
    return () => { vigente = false; clearTimeout(t) }
  }, [texto])

  function elegir(c: ClienteCaja) {
    setCliente(c)
    setTelefono(c.telefono)
    setNombre(c.nombre ?? '')
    setResultados([])
    setCuponId('')
  }

  function limpiar() {
    setCliente(null)
    setTelefono('')
    setNombre('')
    setCuponId('')
  }

  const sugerencias = texto.length >= 3 ? resultados : []

  return (
    <div>
      <p className="label">Cliente</p>
      <div className="grid grid-cols-1 gap-2 relative">
        <input
          name="telefono"
          inputMode="tel"
          placeholder="WhatsApp (opcional)"
          className="input input-sm"
          value={telefono}
          readOnly={cliente != null}
          onChange={e => setTelefono(e.target.value)}
          autoComplete="off"
        />
        <input
          name="nombre"
          placeholder="Nombre (también busca)"
          className="input input-sm"
          value={nombre}
          readOnly={cliente != null}
          onChange={e => setNombre(e.target.value)}
          autoComplete="off"
        />
        {sugerencias.length > 0 && (
          <ul className="rounded-lg border border-[var(--paper-line)] bg-[var(--paper-card)] divide-y divide-[var(--paper-line)] overflow-hidden">
            {sugerencias.map(c => (
              <li key={c.id}>
                <button type="button" onClick={() => elegir(c)} className="w-full text-left px-3 py-2 hover:bg-white/[0.04]">
                  <span className="text-sm text-[var(--ink)]">{c.nombre ?? 'Sin nombre'}</span>
                  <span className="block text-[11px] text-[var(--ink-soft)] tabular">
                    {c.telefono} · {c.total_compras} compras
                    {c.cupones.length > 0 ? ` · ${c.cupones.length} ${c.cupones.length === 1 ? 'cupón' : 'cupones'}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {cliente ? (
        <div className="mt-2 rounded-lg border border-[var(--paper-line)] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--ink-soft)]">
              {cliente.programa_activo
                ? `${cliente.compras_en_ciclo} de ${cliente.compras_necesarias} compras para el premio`
                : `${cliente.total_compras} compras`}
            </p>
            <button type="button" onClick={limpiar} className="text-[11px] link">Cambiar</button>
          </div>
          {cliente.cupones.length > 0 && (
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-semibold text-[var(--ok)] mb-1">Tiene cupones para usar</legend>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input type="radio" name="cupon_id" value="" checked={cuponId === ''} onChange={() => setCuponId('')} />
                No usar ahora
              </label>
              {cliente.cupones.map(cu => (
                <label key={cu.id} className="flex items-start gap-2 text-xs cursor-pointer">
                  <input type="radio" name="cupon_id" value={cu.id} checked={cuponId === cu.id} onChange={() => setCuponId(cu.id)} className="mt-0.5" />
                  <span>
                    <b className="tabular">{cu.codigo}</b> · {describirPremio(cu)}
                    {cu.vence_en ? <span className="text-[var(--ink-soft)]"> · vence {fecha(cu.vence_en)}</span> : null}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
      ) : (
        <p className="text-[11px] text-[var(--ink-soft)] mt-1">
          Si cargás el WhatsApp, la compra suma a su premio{fidelidad.activo ? ` (cada ${fidelidad.compras_necesarias} compras)` : ''}.
        </p>
      )}
    </div>
  )
}
