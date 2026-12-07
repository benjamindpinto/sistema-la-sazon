'use client'

import Image from 'next/image'
import { useState } from 'react'
import { labelTamano, type Tamano } from '@/lib/catalogo'
import { pesos } from '@/lib/formato'
import { imagenCarta } from '@/lib/carta-imagenes'
import { precioMods, resumenMods, type AgregadoDef, type LineaReceta, type ModLinea } from '@/lib/armado'
import EditorHamburguesa from '@/components/EditorHamburguesa'
import EditorPizzita from '@/components/EditorPizzita'
import type { ProductoCaja } from '@/components/PuntoDeVenta'

export type UnidadPromoVista = { producto: ProductoCaja; tamano: Tamano }

function armable(categoria: string) {
  return categoria === 'hamburguesa' || categoria === 'pizzita'
}

/**
 * Armado de una promo: lista lo que incluye y deja editar cada hamburguesa o pizza
 * (sacar ingredientes, agregar extras) igual que si se pidiera suelta.
 * Se usa en la carta pública y en la caja.
 */
export default function PromoArmar({
  promo,
  unidades,
  recetas,
  agregadosHamburguesa = [],
  agregadosPizzita = [],
  modoCliente = false,
  inicial,
  confirmarLabel = 'Agregar promo',
  onClose,
  onDone,
}: {
  promo: { id: string; nombre: string; precio_simple: number }
  unidades: UnidadPromoVista[]
  recetas: Record<string, LineaReceta[]>
  agregadosHamburguesa?: AgregadoDef[]
  agregadosPizzita?: AgregadoDef[]
  /** En la carta: sin tilde "Cobrar", los extras se cobran siempre. */
  modoCliente?: boolean
  inicial?: ModLinea[][]
  confirmarLabel?: string
  onClose: () => void
  onDone: (mods: ModLinea[][]) => void
}) {
  const [mods, setMods] = useState<ModLinea[][]>(() => unidades.map((_, i) => inicial?.[i] ?? []))
  const [editando, setEditando] = useState<number | null>(null)

  const extra = mods.reduce((a, m) => a + precioMods(m), 0)
  const total = promo.precio_simple + extra
  const actual = editando != null ? unidades[editando] : null

  function nombreUnidad(i: number) {
    const u = unidades[i]
    const iguales = unidades.filter(x => x.producto.id === u.producto.id).length
    const nro = unidades.slice(0, i + 1).filter(x => x.producto.id === u.producto.id).length
    return iguales > 1 ? `${u.producto.nombre} ${nro}` : u.producto.nombre
  }

  if (!unidades.length) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 px-4" onClick={onClose}>
        <div className="card p-6 max-w-sm text-center space-y-3" onClick={e => e.stopPropagation()}>
          <p className="text-sm text-[var(--ink-soft)]">Esta promo todavía no tiene productos cargados.</p>
          <button type="button" className="btn" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/55" onClick={onClose}>
        <div
          className="card w-full max-w-lg rounded-b-none sm:rounded-b-xl max-h-[92vh] overflow-y-auto"
          onClick={e => e.stopPropagation()}
        >
          <div className="px-5 pt-5 pb-3 border-b border-[var(--line-soft)] flex items-start justify-between gap-3">
            <div>
              <p className="eyebrow text-[var(--gold)]">Armar promo</p>
              <h2 className="font-display text-lg font-semibold mt-1">{promo.nombre}</h2>
              <p className="text-xs text-[var(--ink-soft)] mt-0.5">
                Precio de la promo {pesos(promo.precio_simple)}. Podés sacar o agregar en cada uno.
              </p>
            </div>
            <button type="button" onClick={onClose} className="text-[var(--ink-soft)] text-xl px-1" aria-label="Cerrar">×</button>
          </div>

          <ul className="px-5 py-4 space-y-3">
            {unidades.map((u, i) => {
              const resumen = resumenMods(mods[i])
              return (
                <li key={i} className="flex items-center gap-3 rounded-xl border border-[var(--line-soft)] p-2.5">
                  <div className="relative w-14 h-14 rounded-lg overflow-hidden shrink-0">
                    <Image src={imagenCarta(u.producto.id, u.producto.categoria, u.producto.nombre)} alt="" fill sizes="56px" className="object-cover" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{nombreUnidad(i)}</p>
                    <p className="text-[11px] text-[var(--ink-soft)]">{labelTamano(u.producto.categoria, u.tamano)}</p>
                    {resumen && <p className="text-[11px] text-[var(--gold)] mt-0.5 break-words">{resumen}</p>}
                  </div>
                  {armable(u.producto.categoria) && (
                    <button type="button" className="btn btn-sm shrink-0" onClick={() => setEditando(i)}>
                      {resumen ? 'Cambiar' : 'Editar'}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>

          <div className="px-5 pb-5 space-y-2">
            {extra > 0 && (
              <p className="text-xs text-[var(--ink-soft)] flex justify-between">
                <span>Extras</span><span className="tabular">+{pesos(extra)}</span>
              </p>
            )}
            <button type="button" className="btn btn-ember w-full py-3 text-base" onClick={() => onDone(mods)}>
              {confirmarLabel} · {pesos(total)}
            </button>
          </div>
        </div>
      </div>

      {actual && editando != null && actual.producto.categoria === 'hamburguesa' && (
        <EditorHamburguesa
          producto={actual.producto}
          tamano={actual.tamano}
          receta={recetas[actual.producto.id] ?? []}
          agregados={agregadosHamburguesa}
          inicial={mods[editando]}
          modoCliente={modoCliente}
          confirmarLabel="Listo"
          onClose={() => setEditando(null)}
          onConfirm={m => {
            setMods(prev => prev.map((x, j) => (j === editando ? m : x)))
            setEditando(null)
          }}
        />
      )}
      {actual && editando != null && actual.producto.categoria === 'pizzita' && (
        <EditorPizzita
          producto={actual.producto}
          tamano={actual.tamano}
          receta={recetas[actual.producto.id] ?? []}
          agregados={agregadosPizzita}
          inicial={mods[editando]}
          modoCliente={modoCliente}
          confirmarLabel="Listo"
          onClose={() => setEditando(null)}
          onConfirm={m => {
            setMods(prev => prev.map((x, j) => (j === editando ? m : x)))
            setEditando(null)
          }}
        />
      )}
    </>
  )
}
