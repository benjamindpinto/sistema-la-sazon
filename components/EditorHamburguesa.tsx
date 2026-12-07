'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { labelTamano, type Tamano } from '@/lib/catalogo'
import { pesos } from '@/lib/formato'
import {
  GRUPOS_AGREGADO,
  precioMods,
  type AgregadoDef,
  type ModLinea,
} from '@/lib/armado'
import type { CapaVisual, LineaReceta } from '@/lib/armado'
import { CapaFila } from '@/components/CapasIngredientes'
import { Modal } from '@/components/ui'
import { vistaHamburguesa, type PiezaVista } from '@/lib/vista-armado'
import type { ProductoCaja } from '@/components/PuntoDeVenta'

const FIJOS = new Set(['ins-pan', 'ins-bollo', 'ins-caja-hamb', 'ins-caja-pizza', 'ins-masa'])

type ItemBase = {
  insumo_id: string
  nombre: string
  capa: CapaVisual
  incluido: boolean
}

export default function EditorHamburguesa({
  producto,
  tamano,
  receta,
  inicial,
  onClose,
  onConfirm,
  /** En carta pública: sin tilde “Cobrar”; el precio del agregado se aplica solo. */
  modoCliente = false,
  confirmarLabel = 'Agregar al ticket',
  agregados,
  accion,
  cat = 'hamburguesa',
  reemplazar,
  totalResto = 0,
}: {
  producto: ProductoCaja
  tamano: Tamano
  receta: LineaReceta[]
  inicial?: ModLinea[]
  onClose: () => void
  onConfirm: (mods: ModLinea[]) => void
  modoCliente?: boolean
  confirmarLabel?: string
  agregados?: AgregadoDef[]
  /** En caja: el formulario guarda la línea aunque el clic de React no corra. */
  accion?: (formData: FormData) => Promise<void>
  cat?: string
  reemplazar?: number
  /** Lo que ya está en el ticket, sin la línea que se está armando. */
  totalResto?: number
}) {
  const baseInicial = useMemo(() => {
    const vistos = new Set<string>()
    const items: ItemBase[] = []
    for (const l of receta) {
      if (FIJOS.has(l.insumo_id) || l.capa === 'caja' || l.capa === 'pan_arriba' || l.capa === 'pan_abajo' || l.capa === 'carne') continue
      if (vistos.has(l.insumo_id)) continue
      vistos.add(l.insumo_id)
      const quitado = inicial?.some(m => m.accion === 'quitar' && m.insumo_id === l.insumo_id)
      items.push({
        insumo_id: l.insumo_id,
        nombre: l.etiqueta.replace(/ \(tapa\)| \(base\)/g, ''),
        capa: l.capa,
        incluido: !quitado,
      })
    }
    return items
  }, [receta, inicial])

  const [base, setBase] = useState(baseInicial)
  const [extras, setExtras] = useState<{ insumo_id: string; cobrar: boolean }[]>(() =>
    (inicial ?? [])
      .filter(m => m.accion === 'agregar')
      .map(m => ({ insumo_id: m.insumo_id, cobrar: m.cobrar })),
  )
  const [pestania, setPestania] = useState<'base' | AgregadoDef['grupo']>('base')
  const disponibles = agregados ?? []
  const defDe = (id: string) => disponibles.find(a => a.id === id) ?? null

  const mods: ModLinea[] = useMemo(() => {
    const out: ModLinea[] = []
    for (const b of base) {
      if (!b.incluido) {
        out.push({
          insumo_id: b.insumo_id,
          nombre: b.nombre,
          accion: 'quitar',
          cobrar: false,
          precio: 0,
          capa: b.capa,
        })
      }
    }
    for (const e of extras) {
      const def = defDe(e.insumo_id)
      if (!def) continue
      out.push({
        insumo_id: e.insumo_id,
        nombre: def.nombre,
        accion: 'agregar',
        cobrar: e.cobrar,
        precio: def.precio,
        capa: def.capa,
      })
    }
    return out
  }, [base, extras])

  const capasPreview = useMemo(() => {
    const piezas: PiezaVista[] = []
    for (const b of base) {
      if (b.incluido) piezas.push({ capa: b.capa, etiqueta: b.nombre, origen: 'receta' })
    }
    for (const e of extras) {
      const def = defDe(e.insumo_id)
      if (def) piezas.push({ capa: def.capa, etiqueta: def.nombre, origen: 'extra' })
    }
    return vistaHamburguesa(tamano, piezas)
  }, [base, extras, tamano])

  const precioBase = tamano === 'triple'
    ? (producto.precio_triple ?? 0)
    : tamano === 'doble'
      ? (producto.precio_doble ?? 0)
      : producto.precio_simple

  if (accion) {
    const pasos = [
      { id: 'base', label: 'Va en' },
      { id: 'aderezo', label: GRUPOS_AGREGADO.aderezo },
      { id: 'topping', label: GRUPOS_AGREGADO.topping },
      { id: 'extra', label: GRUPOS_AGREGADO.extra },
    ] as const
    const uid = producto.id
    const cargoExtras = precioMods(mods)
    const piezasTodas: PiezaVista[] = []
    for (const b of baseInicial) piezasTodas.push({ capa: b.capa, etiqueta: b.nombre, origen: 'receta', id: b.insumo_id })
    for (const a of disponibles) {
      if (baseInicial.some(b => b.insumo_id === a.id)) continue
      piezasTodas.push({ capa: a.capa, etiqueta: a.nombre, origen: 'extra', id: a.id })
    }
    const dibujo = vistaHamburguesa(tamano, piezasTodas)
    const capaActiva = (id?: string) => {
      if (!id) return true
      const b = base.find(x => x.insumo_id === id)
      if (b) return b.incluido
      return extras.some(e => e.insumo_id === id)
    }
    return (
      <Modal open titulo={`Armar · ${producto.nombre}`} subtitulo={`${labelTamano(producto.categoria, tamano)} · base ${pesos(precioBase)}`} onClose={onClose} ancho="max-w-3xl">
        <style>{`
          .pasos-caja .panel { display: none; }
          .pasos-caja:has(input[value="base"]:checked) .panel-base,
          .pasos-caja:has(input[value="aderezo"]:checked) .panel-aderezo,
          .pasos-caja:has(input[value="topping"]:checked) .panel-topping,
          .pasos-caja:has(input[value="extra"]:checked) .panel-extra { display: block; }
          .pasos-caja .tab:has(input:checked) { background-color: var(--gold) !important; color: var(--void) !important; }
          .pasos-caja .fila-extra .cobrar { display: none; }
          .pasos-caja .fila-extra:has(input[name="extra"]:checked) .cobrar { display: flex; }
          .pasos-caja .sin { display: none; }
          .pasos-caja label:not(:has(input[name="lleva"]:checked)) .sin { display: inline-flex; }
          .pasos-caja label:not(:has(input[name="lleva"]:checked)) { opacity: .8; border-color: color-mix(in srgb, var(--danger) 25%, transparent); background: color-mix(in srgb, var(--danger-bg) 40%, transparent); }
          .pasos-caja label:not(:has(input[name="lleva"]:checked)) .nom { text-decoration: line-through; color: var(--ink-soft); }
          .pasos-caja label:has(input[name="lleva"]:checked) { opacity: 1; border-color: var(--line-soft); background: rgba(255,255,255,.03); }
        `}</style>
        <form action={accion} data-base={precioBase} data-resto={totalResto}>
          <input type="hidden" name="producto_id" value={producto.id} />
          <input type="hidden" name="tamano" value={tamano} />
          <input type="hidden" name="cat" value={cat} />
          {reemplazar != null && <input type="hidden" name="reemplazar" value={String(reemplazar)} />}
          <div className="grid grid-cols-1 md:grid-cols-[minmax(220px,280px)_1fr] gap-5">
            <div className="rounded-xl border border-[var(--line-soft)] bg-black/20 p-3 self-start">
              <p className="eyebrow mb-2 text-center">Vista</p>
              <div data-vista-root className="flex flex-col">
                {dibujo.map((c, i) => (
                  <div key={`${c.id ?? 'fijo'}-${c.capa}-${i}`} data-vista={c.id ?? 'fijo'} hidden={c.id ? !capaActiva(c.id) : undefined}>
                    <CapaFila capa={c.capa} etiqueta={c.etiqueta} first={i === 0} overlap={-10} />
                  </div>
                ))}
              </div>
            </div>
            <div className="pasos-caja space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              <div className="flex gap-1 bg-[var(--char)] border border-[var(--line-soft)] rounded-lg p-1 sticky top-0 z-10">
                {pasos.map(p => (
                  <label key={p.id} className="tab flex-1 px-2 py-1.5 rounded-md text-[11px] font-semibold text-center cursor-pointer text-[var(--ink-soft)] hover:bg-white/[0.04] hover:text-[var(--ink)]">
                    <input type="radio" name={`paso-${uid}`} value={p.id} defaultChecked={p.id === 'base'} className="sr-only" />
                    {p.label}
                  </label>
                ))}
              </div>

              <div className="panel panel-base">
                <p className="text-[11px] text-[var(--ink-soft)] mb-2">Desmarcá lo que pide sin. Pan y carne siempre van.</p>
                <ul className="space-y-1.5">
                  {base.map(b => (
                    <li key={b.insumo_id}>
                      <label className="flex items-center gap-3 rounded-lg border border-[var(--line-soft)] px-3 py-2.5 cursor-pointer">
                        <input type="hidden" name="base" value={b.insumo_id} />
                        <input
                          type="checkbox"
                          name="lleva"
                          value={b.insumo_id}
                          checked={b.incluido}
                          onChange={() => toggleBase(b.insumo_id)}
                        />
                        <span className="nom flex-1 text-sm">{b.nombre}</span>
                        <span className="sin chip chip-danger">Sin</span>
                      </label>
                    </li>
                  ))}
                  {baseInicial.length === 0 && <p className="text-xs text-[var(--ink-soft)]">Esta receta no tiene toppings para sacar.</p>}
                </ul>
              </div>

              {pasos.filter(p => p.id !== 'base').map(g => (
                <div key={g.id} className={`panel panel-${g.id}`}>
                  <p className="text-[11px] text-[var(--ink-soft)] mb-2">
                    {g.id === 'aderezo'
                      ? 'Suelen ir gratis; podés marcar cobrar si corresponde.'
                      : 'Se cobran por defecto; desmarcá “Cobrar” si va de regalo.'}
                  </p>
                  <ul className="space-y-1.5">
                    {disponibles.filter(a => a.grupo === g.id).map(a => {
                      const on = extras.find(e => e.insumo_id === a.id)
                      return (
                        <li key={a.id} className="fila-extra rounded-lg border border-[var(--line-soft)] bg-white/[0.03] px-3 py-2.5">
                          <div className="flex items-center gap-3">
                            <label className="flex items-center gap-3 flex-1 cursor-pointer min-w-0">
                              <input
                                type="checkbox"
                                name="extra"
                                value={a.id}
                                checked={!!on}
                                data-precio={a.precio}
                                onChange={() => toggleExtra(a.id)}
                              />
                              <span className="text-sm truncate">{a.nombre}</span>
                              <span className="text-[11px] text-[var(--ink-soft)] shrink-0">{a.precio > 0 ? pesos(a.precio) : 'gratis'}</span>
                            </label>
                            {a.precio > 0 && (
                              <label className="cobrar items-center gap-1.5 text-xs cursor-pointer shrink-0">
                                <input
                                  type="checkbox"
                                  name="cobrar"
                                  value={a.id}
                                  checked={on ? on.cobrar : true}
                                  onChange={() => { if (on) toggleCobrar(a.id) }}
                                />
                                Cobrar
                              </label>
                            )}
                          </div>
                          {on && (
                            <p className="text-[11px] mt-1 ml-7">
                              {on.cobrar && a.precio > 0
                                ? <span className="text-[var(--gold)]">+{pesos(a.precio)} al ticket</span>
                                : <span className="text-[var(--ok)]">Gratis · no suma al precio</span>}
                            </p>
                          )}
                        </li>
                      )
                    })}
                    {disponibles.filter(a => a.grupo === g.id).length === 0 && (
                      <p className="text-xs text-[var(--ink-soft)]">No hay {g.label.toLowerCase()} cargados.</p>
                    )}
                  </ul>
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-[var(--line-soft)]">
            <div className="text-sm">
              <p>
                Total línea: <b data-total-linea className="tabular">{pesos(precioBase + cargoExtras)}</b>
                <span data-desglose hidden={cargoExtras <= 0} className="text-[var(--ink-soft)]"> · base {pesos(precioBase)} + extras <span data-total-extras className="tabular">{pesos(cargoExtras)}</span></span>
              </p>
              <p className="text-[var(--ink-soft)]">Ticket: <b data-total-ticket className="tabular text-[var(--ink)]">{pesos(totalResto + precioBase + cargoExtras)}</b></p>
            </div>
            <div className="flex gap-2">
              <Link href={`/ventas/nueva?cat=${cat}`} className="btn">Cancelar</Link>
              <button type="submit" className="btn btn-primary">{confirmarLabel}</button>
            </div>
          </div>
        </form>
      </Modal>
    )
  }

  const cargoExtras = precioMods(mods)

  function toggleBase(insumoId: string) {
    setBase(prev => prev.map(b => b.insumo_id === insumoId ? { ...b, incluido: !b.incluido } : b))
  }

  function toggleExtra(insumoId: string) {
    setExtras(prev => {
      if (prev.some(e => e.insumo_id === insumoId)) return prev.filter(e => e.insumo_id !== insumoId)
      const def = defDe(insumoId)
      const cobrar = def ? def.precio > 0 : true
      return [...prev, { insumo_id: insumoId, cobrar }]
    })
  }

  function toggleCobrar(insumoId: string) {
    setExtras(prev => prev.map(e => e.insumo_id === insumoId ? { ...e, cobrar: !e.cobrar } : e))
  }

  return (
    <Modal
      open
      titulo={`Armar · ${producto.nombre}`}
      subtitulo={`${labelTamano(producto.categoria, tamano)} · base ${pesos(precioBase)}`}
      onClose={onClose}
      ancho="max-w-3xl"
    >
      <div className="grid grid-cols-1 md:grid-cols-[minmax(220px,280px)_1fr] gap-5">
        <div className="rounded-xl border border-[var(--line-soft)] bg-black/20 p-3 self-start">
          <p className="eyebrow mb-2 text-center">Vista</p>
          <div className="flex flex-col">
            {capasPreview.map((c, i) => (
              <CapaFila
                key={`${c.capa}-${i}`}
                capa={c.capa}
                etiqueta={c.etiqueta}
                first={i === 0}
                overlap={-10}
              />
            ))}
          </div>
        </div>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          <div className="flex gap-1 bg-[var(--char)] border border-[var(--line-soft)] rounded-lg p-1 sticky top-0 z-10">
            {([
              { id: 'base' as const, label: 'Va en' },
              { id: 'aderezo' as const, label: GRUPOS_AGREGADO.aderezo },
              { id: 'topping' as const, label: GRUPOS_AGREGADO.topping },
              { id: 'extra' as const, label: GRUPOS_AGREGADO.extra },
            ]).map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPestania(t.id)}
                className={`flex-1 px-2 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                  pestania === t.id
                    ? 'bg-[var(--gold)] text-[var(--void)]'
                    : 'text-[var(--ink-soft)] hover:bg-white/[0.04] hover:text-[var(--ink)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {pestania === 'base' ? (
            <div>
              <p className="text-[11px] text-[var(--ink-soft)] mb-2">Desmarcá lo que pide sin. Pan y carne siempre van.</p>
              <ul className="space-y-1.5">
                {base.map(b => (
                  <li key={b.insumo_id}>
                    <label className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 cursor-pointer transition-colors ${
                      b.incluido
                        ? 'border-[var(--line-soft)] bg-white/[0.03]'
                        : 'border-[var(--danger)]/25 bg-[var(--danger-bg)]/40 opacity-80'
                    }`}>
                      <input type="checkbox" checked={b.incluido} onChange={() => toggleBase(b.insumo_id)} />
                      <span className={`flex-1 text-sm ${b.incluido ? '' : 'line-through text-[var(--ink-soft)]'}`}>{b.nombre}</span>
                      {!b.incluido && <span className="chip chip-danger">Sin</span>}
                    </label>
                  </li>
                ))}
                {base.length === 0 && <p className="text-xs text-[var(--ink-soft)]">Esta receta no tiene toppings editables.</p>}
              </ul>
            </div>
          ) : (
            <div>
              <p className="text-[11px] text-[var(--ink-soft)] mb-2">
                {modoCliente
                  ? (pestania === 'aderezo'
                    ? 'Aderezos sin cargo. Marcá los que querés sumar.'
                    : 'Al sumarlos se agregan al precio.')
                  : pestania === 'aderezo'
                    ? 'Suelen ir gratis; podés marcar cobrar si corresponde.'
                    : 'Se cobran por defecto; desmarcá “Cobrar” si va de regalo.'}
              </p>
              <ul className="space-y-1.5">
                {disponibles.filter(a => a.grupo === pestania).map(a => {
                  const on = extras.find(e => e.insumo_id === a.id)
                  return (
                    <li key={a.id} className="rounded-lg border border-[var(--line-soft)] bg-white/[0.03] px-3 py-2.5">
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-3 flex-1 cursor-pointer min-w-0">
                          <input type="checkbox" checked={!!on} onChange={() => toggleExtra(a.id)} />
                          <span className="text-sm truncate">{a.nombre}</span>
                          <span className="text-[11px] text-[var(--ink-soft)] shrink-0">
                            {a.precio > 0 ? pesos(a.precio) : 'gratis'}
                          </span>
                        </label>
                        {on && !modoCliente && (
                          <label className="flex items-center gap-1.5 text-xs cursor-pointer shrink-0">
                            <input type="checkbox" checked={on.cobrar} onChange={() => toggleCobrar(a.id)} />
                            Cobrar
                          </label>
                        )}
                      </div>
                      {on && (
                        <p className="text-[11px] mt-1 ml-7">
                          {on.cobrar && a.precio > 0
                            ? <span className="text-[var(--gold)]">+{pesos(a.precio)} al ticket</span>
                            : <span className="text-[var(--ok)]">Gratis · no suma al precio</span>}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-[var(--line-soft)]">
        <div className="text-sm">
          <p>
            Total línea: <b className="tabular">{pesos(precioBase + cargoExtras)}</b>
            {cargoExtras > 0 && <span className="text-[var(--ink-soft)]"> · base {pesos(precioBase)} + extras {pesos(cargoExtras)}</span>}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="btn">Cancelar</button>
          <button type="button" onClick={() => onConfirm(mods)} className="btn btn-primary">
            {confirmarLabel}
          </button>
        </div>
      </div>
    </Modal>
  )
}
