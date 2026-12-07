'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { agregarLineaTicket, agregarPromoTicket, cambiarLineaTicket, registrarVentaDesdeForm, vaciarTicket } from '@/app/actions/ventas'
import type { LineaTicket, VistaLinea } from '@/lib/ticket-caja'
import type { ClienteCaja } from '@/app/actions/ventas'
import {
  CANALES, CATEGORIAS, MEDIOS_PAGO, MODALIDADES, ORDEN_CATEGORIAS, ESTADO_LABEL,
  labelTamano, precioDe, tamanosDe, type Tamano,
} from '@/lib/catalogo'
import { pesos } from '@/lib/formato'
import { MensajeError } from '@/components/ui'
import EditorHamburguesa from '@/components/EditorHamburguesa'
import EditorPizzita from '@/components/EditorPizzita'
import ClienteCajaSelector from '@/components/ClienteCajaSelector'
import PromoArmar from '@/components/PromoArmar'
import type { AgregadoDef, LineaReceta, ModLinea, PromoItem } from '@/lib/armado'

export interface ProductoCaja {
  id: string
  categoria: string
  nombre: string
  descripcion: string | null
  precio_simple: number
  precio_doble: number | null
  precio_triple: number | null
}

type Alcance = Record<string, Partial<Record<string, number | null>>>

export default function PuntoDeVenta({
  productos,
  alcance,
  fidelidad,
  recetas,
  promos = {},
  agregadosHamburguesa = [],
  agregadosPizzita = [],
  categoriaInicial,
  armarInicial = null,
  ticket = [],
  lineasTicket = [],
  reemplazar,
  errorInicial = null,
  clienteInicial = null,
  mesas = 12,
}: {
  productos: ProductoCaja[]
  alcance: Alcance
  fidelidad: { activo: boolean; compras_necesarias: number; mensaje: string | null }
  recetas: Record<string, LineaReceta[]>
  promos?: Record<string, PromoItem[]>
  agregadosHamburguesa?: AgregadoDef[]
  agregadosPizzita?: AgregadoDef[]
  categoriaInicial?: string
  armarInicial?: { producto: ProductoCaja; tamano: Tamano } | null
  ticket?: VistaLinea[]
  lineasTicket?: LineaTicket[]
  reemplazar?: number
  errorInicial?: string | null
  clienteInicial?: ClienteCaja | null
  /** Cantidad de mesas del salón (configuración del local) */
  mesas?: number
}) {
  const categorias = ORDEN_CATEGORIAS.filter(c => productos.some(p => p.categoria === c))
    .concat([...new Set(productos.map(p => p.categoria))].filter(c => !ORDEN_CATEGORIAS.includes(c)))
  const categoria = categoriaInicial && categorias.includes(categoriaInicial) ? categoriaInicial : (categorias[0] ?? 'hamburguesa')
  const [filtro, setFiltro] = useState('')
  const editando = armarInicial
  const [guardandoPromo, startPromo] = useTransition()
  const router = useRouter()

  /** Nombre de un insumo para mostrar el armado guardado en el ticket. */
  function nombreInsumo(id: string) {
    for (const lista of Object.values(recetas)) {
      const l = lista.find(x => x.insumo_id === id)
      if (l) return l.etiqueta
    }
    return [...agregadosHamburguesa, ...agregadosPizzita].find(a => a.id === id)?.nombre ?? ''
  }
  function aMods(a: { quita: string[]; extras: { id: string; cobrar: boolean }[] }): ModLinea[] {
    const precioDeExtra = (id: string) => [...agregadosHamburguesa, ...agregadosPizzita].find(x => x.id === id)?.precio ?? 0
    return [
      ...a.quita.map(id => ({ insumo_id: id, nombre: nombreInsumo(id), accion: 'quitar' as const, cobrar: false, precio: 0 })),
      ...a.extras.map(e => ({ insumo_id: e.id, nombre: nombreInsumo(e.id), accion: 'agregar' as const, cobrar: e.cobrar, precio: precioDeExtra(e.id) })),
    ]
  }
  const unidadesPromo = (promoId: string) =>
    (promos[promoId] ?? []).flatMap(it => {
      const prod = productos.find(x => x.id === it.producto_id)
      return prod ? Array.from({ length: it.cantidad }, () => ({ producto: prod, tamano: it.tamano })) : []
    })

  const lineaEdit = reemplazar != null ? lineasTicket[reemplazar] : undefined
  const modsInicial: ModLinea[] | undefined = lineaEdit
    ? [
        ...lineaEdit.quita.map(id => ({ insumo_id: id, nombre: '', accion: 'quitar' as const, cobrar: false, precio: 0 })),
        ...lineaEdit.extras.map(e => ({ insumo_id: e.id, nombre: '', accion: 'agregar' as const, cobrar: e.cobrar, precio: 0 })),
      ]
    : undefined

  const total = ticket.reduce((acc, l) => acc + l.precio * l.cantidad, 0)
  const unidades = ticket.reduce((acc, l) => acc + l.cantidad, 0)

  const visibles = productos.filter(p =>
    filtro.trim() ? p.nombre.toLowerCase().includes(filtro.trim().toLowerCase()) : p.categoria === categoria
  )

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5 items-start pb-24 lg:pb-0">
      {/* ---------------- Productos ---------------- */}
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          {categorias.map(c => (
            <Link
              key={c}
              href={`/ventas/nueva?cat=${c}`}
              className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors ${
                categoria === c && !filtro ? 'bg-[var(--gold)]/15 text-[var(--gold)] border-[var(--gold)]/50' : 'bg-[var(--paper-card)] border-[var(--paper-line)] text-[var(--ink-soft)] hover:text-[var(--gold)]'
              }`}
            >
              {CATEGORIAS[c]?.label ?? c}
            </Link>
          ))}
          <input
            value={filtro}
            onChange={e => setFiltro(e.target.value)}
            placeholder="Buscar producto..."
            className="input flex-1 min-w-[160px] max-w-[260px]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibles.map(p => {
            const tamanos = tamanosDe(p.categoria).filter(t => precioDe(p, t) != null)
            return (
              <div key={p.id} className="card p-3.5">
                <p className="font-semibold text-[15px] text-[var(--ink)] leading-tight">{p.nombre}</p>
                {p.descripcion && <p className="text-xs text-[var(--ink-soft)] mt-0.5 line-clamp-1">{p.descripcion}</p>}
                <div className={`grid gap-2 mt-3 ${tamanos.length === 3 ? 'grid-cols-3' : tamanos.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {tamanos.map(t => {
                    const quedan = alcance[p.id]?.[t]
                    const enCarrito = ticket.filter(l => l.producto_id === p.id && l.tamano === t).reduce((a, l) => a + l.cantidad, 0)
                    const restante = quedan == null ? null : quedan - enCarrito
                    const arma = p.categoria === 'hamburguesa' || p.categoria === 'pizzita' || p.categoria === 'promo'
                    const clase = `relative rounded-lg border px-2 py-2.5 text-center transition-colors active:scale-[0.98] ${
                      enCarrito > 0
                        ? 'border-[var(--ember)] bg-[color-mix(in_srgb,var(--ember)_8%,var(--paper-card))]'
                        : 'border-[var(--paper-line)] bg-[var(--paper)] hover:border-[var(--ember)]'
                    }`
                    const cuerpo = (
                      <>
                        <span className="block text-[13px] font-semibold text-[var(--ink)]">{labelTamano(p.categoria, t)}</span>
                        <span className="block text-xs text-[var(--ink-soft)] tabular">{pesos(precioDe(p, t))}</span>
                        {restante != null && restante <= 5 && (
                          <span className={`block text-[10.5px] font-semibold mt-0.5 ${restante <= 0 ? 'text-[var(--danger)]' : 'text-[var(--warn)]'}`}>
                            {restante <= 0 ? 'Sin stock' : `Quedan ${restante}`}
                          </span>
                        )}
                        {enCarrito > 0 && (
                          <span className="absolute -top-2 -right-2 min-w-[20px] h-5 px-1 rounded-full bg-[var(--ember)] text-white text-[11px] font-bold flex items-center justify-center">
                            {enCarrito}
                          </span>
                        )}
                      </>
                    )
                    return arma ? (
                      <Link
                        key={t}
                        href={`/ventas/nueva?cat=${p.categoria}&armar=${p.id}&tamano=${t}`}
                        className={clase}
                      >
                        {cuerpo}
                      </Link>
                    ) : (
                      <form key={t} action={agregarLineaTicket}>
                        <input type="hidden" name="producto_id" value={p.id} />
                        <input type="hidden" name="tamano" value={t} />
                        <input type="hidden" name="cat" value={categoria} />
                        <button type="submit" className={`${clase} w-full`}>
                          {cuerpo}
                        </button>
                      </form>
                    )
                  })}
                </div>
              </div>
            )
          })}
          {visibles.length === 0 && <p className="sub col-span-full py-6 text-center">No hay productos que coincidan.</p>}
        </div>
      </div>

      {/* ---------------- Ticket ---------------- */}
      <div id="ticket" className="card lg:sticky lg:top-6">
        <div className="card-head">
          <h2 className="h2">Ticket</h2>
          {ticket.length > 0 && (
            <form action={vaciarTicket}>
              <input type="hidden" name="cat" value={categoria} />
              <button type="submit" className="text-xs text-[var(--ink-soft)] hover:text-[var(--danger)]">Vaciar</button>
            </form>
          )}
        </div>

        <div className="px-5 py-4 space-y-4">
          {/* líneas */}
          {ticket.length === 0 ? (
            <p className="text-sm text-[var(--ink-soft)] text-center py-3">Todavía no cargaste productos.</p>
          ) : (
            <ul className="space-y-2">
              {ticket.map((l, i) => (
                  <li key={`${l.producto_id}-${l.tamano}-${i}`} className="flex items-start gap-2">
                    <div className="flex items-center border border-[var(--paper-line)] rounded-md mt-0.5">
                      <form action={cambiarLineaTicket}>
                        <input type="hidden" name="cat" value={categoria} />
                        <input type="hidden" name="idx" value={String(i)} />
                        <input type="hidden" name="delta" value="-1" />
                        <button type="submit" className="w-7 h-7 text-[var(--ink-soft)] hover:text-[var(--ink)]" aria-label="Uno menos">−</button>
                      </form>
                      <span className="w-6 text-center text-sm font-semibold tabular">{l.cantidad}</span>
                      <form action={cambiarLineaTicket}>
                        <input type="hidden" name="cat" value={categoria} />
                        <input type="hidden" name="idx" value={String(i)} />
                        <input type="hidden" name="delta" value="1" />
                        <button type="submit" className="w-7 h-7 text-[var(--ink-soft)] hover:text-[var(--ink)]" aria-label="Uno más">+</button>
                      </form>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-[var(--ink)] truncate">{l.nombre}</p>
                      <p className="text-[11px] text-[var(--ink-soft)]">
                        {labelTamano(l.categoria, l.tamano)}
                        {l.resumen ? ` · ${l.resumen}` : ''}
                      </p>
                      {(l.categoria === 'hamburguesa' || l.categoria === 'pizzita' || l.categoria === 'promo') && (
                        <Link
                          href={`/ventas/nueva?cat=${l.categoria}&armar=${l.producto_id}&tamano=${l.tamano}&reemplazar=${i}`}
                          className="text-[11px] link mt-0.5"
                        >
                          Editar armado
                        </Link>
                      )}
                    </div>
                    <span className="text-sm tabular">{pesos(l.precio * l.cantidad)}</span>
                  </li>
              ))}
            </ul>
          )}

          <form action={registrarVentaDesdeForm} className="border-t border-[var(--paper-line)] pt-4 space-y-3">
            <input type="hidden" name="cat" value={categoria} />
            <ClienteCajaSelector fidelidad={fidelidad} inicial={clienteInicial} />
            <div>
              <p className="label">Canal</p>
              <select name="canal" defaultValue="mostrador" className="input input-sm">
                {Object.entries(CANALES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <p className="label">Modalidad</p>
              <select name="modalidad" defaultValue="take_away" className="input input-sm">
                {Object.entries(MODALIDADES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <p className="label">Mesa</p>
              <select name="mesa" defaultValue="" className="input input-sm">
                <option value="">Sin mesa · take away o delivery</option>
                {Array.from({ length: mesas }, (_, i) => i + 1).map(n => <option key={n} value={n}>Mesa {n}</option>)}
              </select>
            </div>
            <input name="direccion" placeholder="Dirección, si es delivery" className="input" />
            <div>
              <p className="label">Pago</p>
              <select name="medio_pago" defaultValue="efectivo" className="input input-sm">
                {Object.entries(MEDIOS_PAGO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <input name="notas" placeholder="Notas (sin cebolla, timbre 2B...)" className="input" />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--ink-soft)]">Queda como</span>
              <select name="estado" defaultValue="entregado" className="input input-sm w-auto">
                {['entregado', 'en_preparacion', 'pendiente'].map(e => <option key={e} value={e}>{ESTADO_LABEL[e]}</option>)}
              </select>
            </div>
            <div className="border-t border-[var(--paper-line)] pt-3 space-y-1 text-sm">
              <p className="flex justify-between text-lg font-bold"><span>Total</span><span className="tabular">{pesos(total)}</span></p>
            </div>
            <MensajeError error={errorInicial} />
            <button type="submit" className="btn btn-ember w-full py-3 text-base" disabled={ticket.length === 0}>
              Registrar venta · {pesos(total)}
            </button>
          </form>
        </div>
      </div>

      {ticket.length > 0 && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--char)] px-4 py-3 flex items-center justify-between gap-3">
          <span className="text-white text-sm">{unidades} {unidades === 1 ? 'producto' : 'productos'} · <b className="tabular">{pesos(total)}</b></span>
          <a href="#ticket" className="btn btn-ember btn-sm">Ver ticket y cobrar</a>
        </div>
      )}

      {editando?.producto.categoria === 'promo' && (
        <PromoArmar
          promo={editando.producto}
          unidades={unidadesPromo(editando.producto.id)}
          recetas={recetas}
          agregadosHamburguesa={agregadosHamburguesa}
          agregadosPizzita={agregadosPizzita}
          inicial={lineaEdit?.comp?.map(aMods)}
          confirmarLabel={guardandoPromo ? 'Guardando…' : reemplazar != null ? 'Guardar cambios' : 'Agregar al ticket'}
          onClose={() => router.push(`/ventas/nueva?cat=${categoria}`)}
          onDone={comps => startPromo(() => agregarPromoTicket({
            promo_id: editando.producto.id,
            reemplazar: reemplazar ?? null,
            comp: comps.map(m => ({
              quita: m.filter(x => x.accion === 'quitar').map(x => x.insumo_id),
              extras: m.filter(x => x.accion === 'agregar').map(x => ({ id: x.insumo_id, cobrar: x.cobrar })),
            })),
          }))}
        />
      )}

      {editando?.producto.categoria === 'hamburguesa' && (
        <EditorHamburguesa
          producto={editando.producto}
          tamano={editando.tamano}
          receta={recetas[editando.producto.id] ?? []}
          inicial={modsInicial}
          agregados={agregadosHamburguesa}
          onClose={() => {}}
          onConfirm={() => {}}
          accion={agregarLineaTicket}
          cat={categoria}
          reemplazar={reemplazar}
          totalResto={total - (reemplazar != null && ticket[reemplazar] ? ticket[reemplazar].precio * ticket[reemplazar].cantidad : 0)}
        />
      )}
      {editando?.producto.categoria === 'pizzita' && (
        <EditorPizzita
          producto={editando.producto}
          tamano={editando.tamano}
          receta={recetas[editando.producto.id] ?? []}
          inicial={modsInicial}
          agregados={agregadosPizzita}
          onClose={() => {}}
          onConfirm={() => {}}
          accion={agregarLineaTicket}
          cat={categoria}
          reemplazar={reemplazar}
          totalResto={total - (reemplazar != null && ticket[reemplazar] ? ticket[reemplazar].precio * ticket[reemplazar].cantidad : 0)}
        />
      )}
    </div>
  )
}
