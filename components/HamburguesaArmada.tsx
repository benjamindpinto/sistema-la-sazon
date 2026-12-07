'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { guardarRecetaDesdeForm, sacarComponenteDesdeForm, sumarComponenteDesdeForm } from '@/app/actions/menu'
import { labelTamano, precioDe, tamanosDe, type Tamano } from '@/lib/catalogo'
import { cantidad, num, pesos } from '@/lib/formato'
import type { AgregadoDef } from '@/lib/armado'
import type { CapaVisual, LineaReceta } from '@/lib/armado'
import { CapaFila } from '@/components/CapasIngredientes'
import { colorMargen, type ProductoMenu } from '@/components/TablaMenu'
import { MensajeError } from '@/components/ui'

type InsumoInfo = {
  id: string
  nombre: string
  unidad: string
  costo_unitario: number
  stock_actual: number
}

const FIJOS_CAPA = new Set<CapaVisual>(['pan_arriba', 'pan_abajo', 'carne', 'caja', 'masa'])

function cantDe(l: LineaReceta, t: Tamano) {
  return t === 'simple' ? l.cant_simple : t === 'doble' ? l.cant_doble : l.cant_triple
}

/** De arriba hacia abajo, como se arma en la plancha. */
const ARRIBA: CapaVisual[] = [
  'lechuga', 'tomate',
  'cebolla_morada', 'cebolla_caramelizada', 'cebolla_pluma', 'cebolla', 'pepinos',
  'huevo', 'aros', 'crispy', 'panceta',
]
const SALSAS: CapaVisual[] = ['salsa_triple', 'salsa_sazon', 'salsa_panceta', 'bbq', 'mostaza']
const PIZZA: CapaVisual[] = [
  'oliva', 'albahaca', 'cherry', 'morrones', 'jamon', 'pepperoni',
  'cebolla_pluma', 'cebolla', 'nueces', 'parmesano', 'azul', 'muzza', 'tomate',
  'salsa_tomate', 'masa',
]

function puesto(orden: readonly string[], capa: string) {
  const i = orden.indexOf(capa)
  return i === -1 ? 80 : i
}

type CapaVista = { key: string; capa: CapaVisual; etiqueta: string; linea: LineaReceta; idxReceta: number }

function capaVista(linea: LineaReceta, idx: number, capa: CapaVisual, etiqueta: string, v = 0): CapaVista {
  return { key: `${capa}-${linea.insumo_id}-${idx}-${v}`, capa, etiqueta, linea, idxReceta: idx }
}

function capasParaTamano(receta: LineaReceta[], tamano: Tamano, esPizza: boolean): CapaVista[] {
  const items = receta
    .map((linea, idx) => ({ linea, idx }))
    .filter(({ linea }) => linea.capa !== 'caja' && cantDe(linea, tamano) > 0)

  if (esPizza) {
    return [...items]
      .sort((a, b) => puesto(PIZZA, a.linea.capa) - puesto(PIZZA, b.linea.capa))
      .map(({ linea, idx }) => capaVista(linea, idx, linea.capa, linea.etiqueta))
  }

  const veces = tamano === 'triple' ? 3 : tamano === 'doble' ? 2 : 1
  const pan = items.find(x => x.linea.capa === 'pan_arriba' || x.linea.capa === 'pan_abajo')
  const quesos = items.filter(x => x.linea.capa === 'cheddar')
  const carnes = items.filter(x => x.linea.capa === 'carne')
  const resto = items.filter(x => !['pan_arriba', 'pan_abajo', 'cheddar', 'carne'].includes(x.linea.capa))
  const arriba = resto
    .filter(x => !SALSAS.includes(x.linea.capa))
    .sort((a, b) => puesto(ARRIBA, a.linea.capa) - puesto(ARRIBA, b.linea.capa))
  const salsas = resto
    .filter(x => SALSAS.includes(x.linea.capa))
    .sort((a, b) => puesto(SALSAS, a.linea.capa) - puesto(SALSAS, b.linea.capa))

  const out: CapaVista[] = []
  if (pan) out.push(capaVista(pan.linea, pan.idx, 'pan_arriba', 'Pan (tapa)'))
  for (const x of arriba) out.push(capaVista(x.linea, x.idx, x.linea.capa, x.linea.etiqueta))
  for (let v = 0; v < veces; v++) {
    for (const q of quesos) out.push(capaVista(q.linea, q.idx, 'cheddar', q.linea.etiqueta, v))
    for (const c of carnes) out.push(capaVista(c.linea, c.idx, 'carne', c.linea.etiqueta, v))
  }
  for (const s of salsas) out.push(capaVista(s.linea, s.idx, s.linea.capa, s.linea.etiqueta))
  if (pan) out.push(capaVista(pan.linea, pan.idx, 'pan_abajo', 'Pan (base)'))
  return out
}

const TEXTO_AVISO: Record<string, string> = {
  '1': 'Receta guardada.',
  sumado: 'Componente sumado a la receta.',
  sacado: 'Componente sacado de la receta.',
}

export default function HamburguesaArmada({
  producto,
  receta: recetaInicial,
  insumos,
  extras,
  tamanoInicial,
  editandoInicial = false,
  avisoInicial = '',
  errorInicial = '',
}: {
  producto: ProductoMenu
  receta: LineaReceta[]
  insumos: InsumoInfo[]
  extras?: AgregadoDef[]
  tamanoInicial?: Tamano
  editandoInicial?: boolean
  avisoInicial?: string
  errorInicial?: string
}) {
  const tamanos = tamanosDe(producto.categoria).filter(t => precioDe(producto, t) != null)
  const tamano: Tamano = tamanoInicial && tamanos.includes(tamanoInicial) ? tamanoInicial : (tamanos[0] ?? 'simple')
  const editando = editandoInicial
  const [receta, setReceta] = useState(() => recetaInicial.map(l => ({ ...l })))
  const [seleccion, setSeleccion] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(avisoInicial ? (TEXTO_AVISO[avisoInicial] ?? avisoInicial) : null)

  const porId = useMemo(() => new Map(insumos.map(i => [i.id, i])), [insumos])
  const esPizza = producto.categoria === 'pizzita'
  const capas = capasParaTamano(receta, tamano, esPizza)
  const capaSel = capas.find(c => c.key === seleccion) ?? null

  const lineasCosto = receta
    .filter(l => cantDe(l, tamano) > 0)
    .map(l => {
      const ins = porId.get(l.insumo_id)
      const cant = cantDe(l, tamano)
      const costo = (ins?.costo_unitario ?? 0) * cant
      return { ...l, cant, costo, ins }
    })

  const insumosUnicos = new Map<string, typeof lineasCosto[number]>()
  for (const l of lineasCosto) {
    const prev = insumosUnicos.get(l.insumo_id)
    if (!prev) insumosUnicos.set(l.insumo_id, { ...l })
    else insumosUnicos.set(l.insumo_id, { ...prev, cant: prev.cant + l.cant, costo: prev.costo + l.costo })
  }
  const filas = [...insumosUnicos.values()].sort((a, b) => {
    const orden = esPizza ? PIZZA : ['pan_abajo', 'pan_arriba', ...ARRIBA, 'cheddar', 'carne', ...SALSAS]
    return puesto(orden, a.capa) - puesto(orden, b.capa)
  })
  const costoTotal = filas.reduce((a, l) => a + l.costo, 0)
  const precio = precioDe(producto, tamano) ?? 0
  const margen = precio > 0 ? ((precio - costoTotal) / precio) * 100 : 0

  const catalogoExtras = extras ?? []
  const yaEnReceta = new Set(receta.map(l => l.insumo_id))
  const paraAgregar = catalogoExtras.filter(a => !yaEnReceta.has(a.id))
  const idsExtra = new Set(catalogoExtras.map(a => a.id))
  const otrosInsumos = insumos.filter(i => !yaEnReceta.has(i.id) && !idsExtra.has(i.id))

  function cambiarCant(insumoId: string, campo: 'cant_simple' | 'cant_doble' | 'cant_triple', valor: string) {
    const n = Number(valor.replace(',', '.'))
    if (!Number.isFinite(n) || n < 0) return
    setReceta(prev => prev.map(l => (l.insumo_id === insumoId ? { ...l, [campo]: n } : l)))
    setAviso(null)
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] gap-6 items-start">
      <div className="card p-5 md:p-7 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_15%,rgba(252,228,180,0.05),transparent_55%)] pointer-events-none" />
        <div className="relative flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <p className="eyebrow">{esPizza ? 'Armado de la pizzita' : 'Hamburguesa armada'}</p>
            <p className="text-xs text-[var(--ink-soft)] mt-0.5">Tocá una capa · el detalle sale abajo</p>
          </div>
          <div className="flex gap-1 bg-[var(--char)] border border-[var(--line-soft)] rounded-lg p-1">
            {tamanos.map(t => (
              <Link
                key={t}
                href={`/menu/${producto.id}?tamano=${t}${editando ? '&editar=1' : ''}`}
                className={`px-3 py-1.5 rounded-md text-xs font-medium ${tamano === t ? 'bg-[var(--ink)] text-[var(--void)]' : 'text-[var(--ink-soft)] hover:bg-white/[0.04]'}`}
              >
                {labelTamano(producto.categoria, t)}
              </Link>
            ))}
          </div>
        </div>

        <div className={`relative mx-auto max-w-md ${esPizza ? 'pt-2' : 'pt-4'}`}>
          <div className="flex flex-col items-stretch">
            {capas.map((c, i) => {
              const activo = seleccion === c.key
              return (
                <CapaFila
                  key={c.key}
                  capa={c.capa}
                  etiqueta={c.etiqueta}
                  first={i === 0}
                  overlap={esPizza ? -10 : -14}
                  activo={activo}
                  onClick={() => setSeleccion(activo ? null : c.key)}
                />
              )
            })}
          </div>
        </div>

        {/* Detalle abajo: no se corta con el borde del card */}
        <div className="relative mt-5 rounded-xl border border-[var(--line-soft)] bg-[var(--char)]/80 px-4 py-3 min-h-[72px]">
          {capaSel ? (
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow text-[var(--gold)]">Capa seleccionada</p>
                <p className="font-display text-lg font-semibold mt-0.5">{capaSel.etiqueta}</p>
                <p className="text-xs text-[var(--ink-soft)] mt-1">
                  {cantidad(cantDe(capaSel.linea, tamano), porId.get(capaSel.linea.insumo_id)?.unidad ?? '')}
                  {' · '}
                  <Link href={`/stock/${capaSel.linea.insumo_id}`} className="link">ver en stock</Link>
                </p>
              </div>
              {editando && !FIJOS_CAPA.has(capaSel.capa) && (
                <form action={sacarComponenteDesdeForm}>
                  <input type="hidden" name="producto_id" value={producto.id} />
                  <input type="hidden" name="tamano" value={tamano} />
                  <input type="hidden" name="sacar" value={capaSel.linea.insumo_id} />
                  {receta.filter(l => l.capa !== 'pan_arriba').map(l => (
                    <span key={l.insumo_id}>
                      <input type="hidden" name="ids" value={l.insumo_id} />
                      <input type="hidden" name={`simple:${l.insumo_id}`} value={String(l.cant_simple)} />
                      <input type="hidden" name={`doble:${l.insumo_id}`} value={String(l.cant_doble)} />
                      <input type="hidden" name={`triple:${l.insumo_id}`} value={String(l.cant_triple)} />
                    </span>
                  ))}
                  <button type="submit" className="btn btn-sm btn-danger">Sacar de la receta</button>
                </form>
              )}
            </div>
          ) : (
            <p className="text-sm text-[var(--ink-soft)] text-center py-2">
              Elegí una capa del despiece para ver el insumo acá abajo.
            </p>
          )}
        </div>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div className="card p-4">
            <p className="eyebrow mb-1">Precio</p>
            <p className="font-display text-xl font-bold tabular">{pesos(precio)}</p>
          </div>
          <div className="card p-4">
            <p className="eyebrow mb-1">Costo receta</p>
            <p className="font-display text-xl font-bold tabular">{pesos(costoTotal)}</p>
          </div>
          <div className="card p-4">
            <p className="eyebrow mb-1">Margen</p>
            <p className={`font-display text-xl font-bold tabular ${colorMargen(margen)}`}>{num(margen, 0)}%</p>
          </div>
        </div>

        <div className="card overflow-hidden">
        <form id="receta-form" action={guardarRecetaDesdeForm}>
          <input type="hidden" name="producto_id" value={producto.id} />
          <input type="hidden" name="tamano" value={tamano} />
          <div className="card-head flex-wrap gap-2">
            <div>
              <h2 className="h2">Insumos de la receta</h2>
              <p className="text-xs text-[var(--ink-soft)] mt-0.5">
                {editando ? 'Agregá o sacá componentes y guardá' : `Cantidades · ${labelTamano(producto.categoria, tamano).toLowerCase()}`}
              </p>
            </div>
            {!editando ? (
              <Link href={`/menu/${producto.id}?tamano=${tamano}&editar=1`} className="btn btn-sm btn-primary">
                Modificar receta
              </Link>
            ) : (
              <div className="flex gap-1.5">
                <Link href={`/menu/${producto.id}?tamano=${tamano}`} className="btn btn-sm">Descartar</Link>
                <button type="submit" className="btn btn-sm btn-primary">Guardar</button>
              </div>
            )}
          </div>

          {editando && (
            <div className="px-4 py-3 border-b border-[var(--line-soft)] flex flex-wrap gap-2 items-center bg-white/[0.02]">
              <select name="sumar_id" className="input input-sm flex-1 min-w-[160px]" defaultValue="">
                <option value="">Agregar componente…</option>
                {paraAgregar.length > 0 && (
                  <optgroup label="Agregados">
                    {paraAgregar.map(a => (
                      <option key={a.id} value={a.id}>{a.nombre}</option>
                    ))}
                  </optgroup>
                )}
                {otrosInsumos.length > 0 && (
                  <optgroup label="Insumos del stock">
                    {otrosInsumos.map(i => (
                      <option key={i.id} value={i.id}>{i.nombre}</option>
                    ))}
                  </optgroup>
                )}
              </select>
              <button type="submit" formAction={sumarComponenteDesdeForm} className="btn btn-sm btn-ember">
                + Sumar
              </button>
            </div>
          )}
        </form>

          <div className="overflow-x-auto">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Insumo</th>
                  {editando ? (
                    <>
                      <th className="num">Simple</th>
                      <th className="num">Doble</th>
                      <th className="num">Triple</th>
                      <th></th>
                    </>
                  ) : (
                    <>
                      <th className="num">Cantidad</th>
                      <th className="num">Costo</th>
                      <th className="num">Stock</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {editando
                  ? receta
                    .filter(l => l.capa !== 'pan_arriba')
                    .map(l => {
                      const esFijo = FIJOS_CAPA.has(l.capa) || l.capa === 'pan_arriba'
                      const ins = porId.get(l.insumo_id)
                      return (
                        <tr key={`${l.insumo_id}-${l.capa}`}>
                          <td>
                            <input type="hidden" name="ids" value={l.insumo_id} form="receta-form" />
                            <p className="font-medium">{ins?.nombre ?? l.etiqueta}</p>
                            <p className="text-[11px] text-[var(--ink-soft)]">{l.etiqueta}</p>
                          </td>
                          {(['cant_simple', 'cant_doble', 'cant_triple'] as const).map(campo => (
                            <td key={campo} className="num">
                              <input
                                className="input input-sm w-16 text-right"
                                inputMode="decimal"
                                name={`${campo === 'cant_simple' ? 'simple' : campo === 'cant_doble' ? 'doble' : 'triple'}:${l.insumo_id}`}
                                form="receta-form"
                                defaultValue={String(l[campo])}
                                onChange={e => cambiarCant(l.insumo_id, campo, e.target.value)}
                              />
                            </td>
                          ))}
                          <td className="text-right">
                            {!esFijo && (
                              <form action={sacarComponenteDesdeForm}>
                                <input type="hidden" name="producto_id" value={producto.id} />
                                <input type="hidden" name="tamano" value={tamano} />
                                <input type="hidden" name="sacar" value={l.insumo_id} />
                                {receta.filter(x => x.capa !== 'pan_arriba').map(x => (
                                  <span key={x.insumo_id}>
                                    <input type="hidden" name="ids" value={x.insumo_id} />
                                    <input type="hidden" name={`simple:${x.insumo_id}`} value={String(x.cant_simple)} />
                                    <input type="hidden" name={`doble:${x.insumo_id}`} value={String(x.cant_doble)} />
                                    <input type="hidden" name={`triple:${x.insumo_id}`} value={String(x.cant_triple)} />
                                  </span>
                                ))}
                                <button type="submit" className="text-xs text-[var(--danger)] hover:underline">Sacar</button>
                              </form>
                            )}
                          </td>
                        </tr>
                      )
                    })
                  : filas.map(l => (
                    <tr
                      key={l.insumo_id}
                      className={capaSel?.linea.insumo_id === l.insumo_id ? 'bg-[var(--gold)]/[0.06]' : ''}
                    >
                      <td>
                        <button
                          type="button"
                          className="text-left font-medium hover:underline"
                          onClick={() => {
                            const hit = capas.find(c => c.linea.insumo_id === l.insumo_id)
                            if (hit) setSeleccion(hit.key)
                          }}
                        >
                          {l.ins?.nombre ?? l.etiqueta}
                        </button>
                        <p className="text-[11px] text-[var(--ink-soft)]">{l.etiqueta}</p>
                      </td>
                      <td className="num tabular">{cantidad(l.cant, l.ins?.unidad ?? '')}</td>
                      <td className="num tabular">{pesos(l.costo)}</td>
                      <td className="num tabular text-xs text-[var(--ink-soft)]">
                        {l.ins ? cantidad(l.ins.stock_actual, l.ins.unidad) : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        <MensajeError error={errorInicial || null} />
        {aviso && (
          <div className="card px-4 py-2.5 text-sm bg-[var(--ok-bg)] border-[var(--ok)]/30 text-[var(--ok)]">
            {aviso}
          </div>
        )}
      </div>
    </div>
  )
}
