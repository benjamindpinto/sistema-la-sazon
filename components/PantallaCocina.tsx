'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { datosCocina } from '@/app/actions/cocina'
import { cambiarEstadoVenta } from '@/app/actions/ventas'
import { logout } from '@/app/actions/auth'
import { MODALIDADES, labelTamano } from '@/lib/catalogo'
import { siguienteEstado } from '@/lib/estados-venta'
import type { ItemCocina, ModCocina, PedidoCocina } from '@/lib/datos/cocina'
import { EVENTO_CAMBIO } from '@/components/TiempoReal'

/** Con tiempo real los pedidos llegan al instante; el sondeo queda de respaldo por si se corta. */
const CADA_MS = 30000
/** Minutos a partir de los que un pedido se marca demorado */
const DEMORA_MIN = 25

/** Pitido corto con WebAudio (no necesita archivos de sonido). */
function pitar(ctx: AudioContext) {
  const t = ctx.currentTime
  for (const [i, f] of [880, 1175].entries()) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.value = f
    o.type = 'sine'
    g.gain.setValueAtTime(0.0001, t + i * 0.22)
    g.gain.exponentialRampToValueAtTime(0.35, t + i * 0.22 + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.2)
    o.connect(g).connect(ctx.destination)
    o.start(t + i * 0.22)
    o.stop(t + i * 0.22 + 0.22)
  }
}

function minutos(desde: string, ahora: number) {
  return ahora ? Math.max(0, Math.floor((ahora - new Date(desde).getTime()) / 60000)) : 0
}

export default function PantallaCocina({ inicial, soloCocina = false }: { inicial: PedidoCocina[]; soloCocina?: boolean }) {
  const [pedidos, setPedidos] = useState(inicial)
  const [ahora, setAhora] = useState(0)
  const [sonido, setSonido] = useState(false)
  const [sinConexion, setSinConexion] = useState(false)
  const [moviendo, setMoviendo] = useState<string | null>(null)
  const [nuevos, setNuevos] = useState<Set<string>>(new Set())
  const conocidos = useRef(new Set(inicial.map(p => p.id)))
  const audio = useRef<AudioContext | null>(null)
  const sonidoRef = useRef(false)

  const actualizar = useCallback(async () => {
    try {
      const data = await datosCocina()
      const llegaron = data.filter(p => !conocidos.current.has(p.id))
      for (const p of data) conocidos.current.add(p.id)
      setPedidos(data)
      setSinConexion(false)
      if (llegaron.length) {
        setNuevos(prev => new Set([...prev, ...llegaron.map(p => p.id)]))
        if (sonidoRef.current && audio.current) pitar(audio.current)
      }
    } catch {
      setSinConexion(true)
    }
  }, [])

  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 15000)
    const primero = setTimeout(() => setAhora(Date.now()), 0)
    const sondeo = setInterval(actualizar, CADA_MS)
    window.addEventListener(EVENTO_CAMBIO, actualizar)
    return () => { clearInterval(reloj); clearTimeout(primero); clearInterval(sondeo); window.removeEventListener(EVENTO_CAMBIO, actualizar) }
  }, [actualizar])

  function activarSonido() {
    if (!audio.current) audio.current = new AudioContext()
    void audio.current.resume()
    const nuevo = !sonido
    setSonido(nuevo)
    sonidoRef.current = nuevo
    if (nuevo) pitar(audio.current)
  }

  async function avanzar(p: PedidoCocina) {
    const next = siguienteEstado(p.estado, p.modalidad)
    if (!next) return
    setMoviendo(p.id)
    setNuevos(prev => { const s = new Set(prev); s.delete(p.id); return s })
    setPedidos(prev => next === 'en_preparacion'
      ? prev.map(x => (x.id === p.id ? { ...x, estado: 'en_preparacion' } : x))
      : prev.filter(x => x.id !== p.id))
    const r = await cambiarEstadoVenta(p.id, next)
    setMoviendo(null)
    if (r.error) {
      alert(r.error)
      void actualizar()
    }
  }

  const columnas = [
    { id: 'pendiente', titulo: 'Nuevos', vacio: 'No hay pedidos nuevos', lista: pedidos.filter(p => p.estado === 'pendiente') },
    { id: 'en_preparacion', titulo: 'En cocina', vacio: 'Nada en preparación', lista: pedidos.filter(p => p.estado === 'en_preparacion') },
  ]

  return (
    <div className="min-h-screen bg-[var(--void)] text-[var(--ink)] px-4 py-4 md:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-2xl font-bold">Cocina</h1>
          <span className="text-sm text-[var(--ink-soft)] tabular">
            {ahora ? new Date(ahora).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : ''}
          </span>
          {sinConexion && <span className="chip chip-danger">Sin conexión · reintentando</span>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={activarSonido}
            className={`btn btn-sm ${sonido ? 'btn-ember' : ''}`}
            aria-pressed={sonido}
          >
            {sonido ? '🔔 Sonido activado' : '🔕 Activar sonido'}
          </button>
          {soloCocina ? (
            <form action={logout}><button type="submit" className="btn btn-sm">Salir</button></form>
          ) : (
            <Link href="/ventas?vista=cola" className="btn btn-sm">Panel</Link>
          )}
        </div>
      </header>

      {!sonido && (
        <p className="mb-4 text-sm text-[var(--warn)]">
          Tocá “Activar sonido” para que suene cuando entra un pedido (el navegador lo pide una vez).
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {columnas.map(col => (
          <section key={col.id}>
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-[var(--ink-soft)] mb-2">
              {col.titulo}
              <span className="chip chip-neutral tabular">{col.lista.length}</span>
            </h2>
            {col.lista.length === 0 ? (
              <p className="card px-4 py-10 text-center text-[var(--ink-mute)]">{col.vacio}</p>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                {col.lista.map(p => {
                  const min = minutos(p.creado_en, ahora)
                  const demorado = min >= DEMORA_MIN
                  const next = siguienteEstado(p.estado, p.modalidad)
                  return (
                    <article
                      key={p.id}
                      className={`card overflow-hidden ${nuevos.has(p.id) ? 'ring-2 ring-[var(--ember)]' : ''} ${demorado ? 'border-[var(--danger)]' : ''}`}
                    >
                      <div className="px-4 py-3 flex items-start justify-between gap-2 border-b border-[var(--line-soft)]">
                        <div className="min-w-0">
                          <p className="text-lg font-bold leading-tight">
                            <span className="tabular">#{p.numero}</span>{' '}
                            {p.mesa != null ? `Mesa ${p.mesa}` : MODALIDADES[p.modalidad] ?? p.modalidad}
                          </p>
                          <p className="text-xs text-[var(--ink-soft)] mt-0.5 truncate">
                            {p.origen === 'carta' ? 'Carta QR' : 'Caja'}
                            {p.cliente ? ` · ${p.cliente}` : ''}
                          </p>
                        </div>
                        <span className={`chip shrink-0 tabular ${demorado ? 'chip-danger' : 'chip-neutral'}`}>
                          {ahora ? `${min} min` : '…'}
                        </span>
                      </div>

                      <ul className="px-4 py-3 space-y-2.5">
                        {p.items.map((it, i) => <Item key={i} it={it} />)}
                      </ul>

                      {p.nota && (
                        <p className="px-4 pb-3 text-sm text-[var(--warn)] break-words">📝 {p.nota}</p>
                      )}

                      {next && (
                        <button
                          type="button"
                          disabled={moviendo === p.id}
                          onClick={() => avanzar(p)}
                          className={`w-full py-3.5 text-base font-semibold ${
                            p.estado === 'pendiente' ? 'bg-[var(--gold)] text-[var(--void)]' : 'bg-[var(--ember)] text-white'
                          } disabled:opacity-60`}
                        >
                          {p.estado === 'pendiente' ? 'Empezar' : next === 'en_camino' ? 'Listo · sale delivery' : 'Listo'}
                        </button>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}

function Mods({ mods }: { mods: ModCocina[] }) {
  if (!mods.length) return null
  return (
    <p className="text-sm mt-0.5 flex flex-wrap gap-x-2">
      {mods.map((m, i) => (
        <span key={i} className={m.accion === 'quitar' ? 'text-[var(--danger)] font-semibold' : 'text-[var(--ok)] font-semibold'}>
          {m.accion === 'quitar' ? `SIN ${m.insumo.toLowerCase()}` : `+ ${m.insumo.toLowerCase()}`}
        </span>
      ))}
    </p>
  )
}

function Item({ it }: { it: ItemCocina }) {
  const propios = it.mods.filter(m => m.componente == null)
  const unidades = it.incluye.flatMap(u => Array.from({ length: u.cantidad }, () => u))
  return (
    <li>
      <p className="text-base font-semibold">
        <span className="tabular">{it.cantidad}×</span> {it.nombre}
        {it.categoria !== 'promo' && <span className="text-[var(--ink-soft)] font-normal"> · {labelTamano(it.categoria, it.tamano as 'simple')}</span>}
        {it.regalo && <span className="chip chip-ok ml-2 align-middle">Regalo</span>}
      </p>
      <Mods mods={propios} />
      {unidades.length > 0 && (
        <ul className="mt-1 ml-3 pl-3 border-l border-[var(--line-soft)] space-y-1">
          {unidades.map((u, i) => {
            const n = i + 1
            const iguales = unidades.filter(x => x.nombre === u.nombre).length
            const nro = unidades.slice(0, n).filter(x => x.nombre === u.nombre).length
            return (
              <li key={i} className="text-sm">
                {u.nombre}{iguales > 1 ? ` ${nro}` : ''}
                <span className="text-[var(--ink-soft)]"> · {labelTamano(u.categoria, u.tamano as 'simple')}</span>
                <Mods mods={it.mods.filter(m => m.componente === n)} />
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}
