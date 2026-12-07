'use client'

import Image from 'next/image'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { crearPedidoCarta } from '@/app/actions/carta'
import { CATEGORIAS, labelTamano, precioDe, tamanosDe, type Tamano } from '@/lib/catalogo'
import { pesos } from '@/lib/formato'
import { vistaHamburguesa, vistaPizza, type PiezaVista } from '@/lib/vista-armado'
import { imagenCarta } from '@/lib/carta-imagenes'
import { precioMods, resumenMods, type AgregadoDef, type ModLinea } from '@/lib/armado'
import type { CapaVisual, LineaReceta, PromoItem } from '@/lib/armado'
import type { ProductoMenu } from '@/components/TablaMenu'
import { CapaFila, labelCapa } from '@/components/CapasIngredientes'
import CartaNav from '@/components/CartaNav'
import EditorHamburguesa from '@/components/EditorHamburguesa'
import EditorPizzita from '@/components/EditorPizzita'
import PromoArmar, { type UnidadPromoVista } from '@/components/PromoArmar'

function esEditableCarta(categoria: string) {
  return categoria === 'hamburguesa' || categoria === 'pizzita'
}

function esDestacadoCat(categoria: string) {
  return categoria === 'hamburguesa' || categoria === 'pizzita' || categoria === 'promo'
}

type Linea = {
  key: string
  producto_id: string
  nombre: string
  categoria: string
  tamano: Tamano
  precio: number
  cantidad: number
  mods: ModLinea[]
  mods_resumen: string
  extra: number
  /** Promos: armado de cada unidad que incluye, en orden. */
  componentes?: ModLinea[][]
}

/** Dibujo del armado, en el mismo orden que la caja (pan, toppings, medallones, salsas, base). */
function capasPreview(receta: LineaReceta[], tamano: Tamano, categoria: string): { capa: CapaVisual; etiqueta: string }[] {
  const piezas: PiezaVista[] = []
  for (const l of receta) {
    const cant = tamano === 'triple' ? l.cant_triple : tamano === 'doble' ? l.cant_doble : l.cant_simple
    if (!(cant > 0) || ['caja', 'pan_arriba', 'pan_abajo', 'carne', 'masa', 'salsa_tomate'].includes(l.capa)) continue
    piezas.push({ capa: l.capa, etiqueta: labelCapa(l.capa, l.etiqueta), origen: 'receta' })
  }
  return categoria === 'pizzita' ? vistaPizza(piezas) : vistaHamburguesa(tamano, piezas)
}

export default function CartaPedido({
  productos,
  categorias,
  mesa,
  tokenMesa = null,
  whatsappConfigurado = true,
  recetas,
  promos = {},
  agregadosHamburguesa,
  agregadosPizzita,
  totalMesa = 0,
  cerrada = null,
}: {
  productos: ProductoMenu[]
  categorias: string[]
  mesa: number | null
  /** Código del QR de la mesa: el servidor lo vuelve a validar al recibir el pedido. */
  tokenMesa?: string | null
  /** Sin WhatsApp del local configurado no se pueden tomar pedidos por WhatsApp. */
  whatsappConfigurado?: boolean
  recetas: Record<string, LineaReceta[]>
  /** Lo que incluye cada promo (se vende como una sola línea a su precio). */
  promos?: Record<string, PromoItem[]>
  agregadosHamburguesa?: AgregadoDef[]
  agregadosPizzita?: AgregadoDef[]
  /** Lo que la mesa ya pidió antes (para mostrar la cuenta acumulada). */
  totalMesa?: number
  /** Fuera de horario o pausada: mensaje para el cliente; null si toma pedidos. */
  cerrada?: string | null
}) {
  const modo = mesa != null ? 'mesa' : 'whatsapp'
  const [carrito, setCarrito] = useState<Linea[]>([])
  const [abierto, setAbierto] = useState(false)
  const [filtro, setFiltro] = useState(categorias[0] ?? '')
  const [detalle, setDetalle] = useState<ProductoMenu | null>(null)
  const [tamanoDet, setTamanoDet] = useState<Tamano>('simple')
  const [editando, setEditando] = useState<{ producto: ProductoMenu; tamano: Tamano; inicial?: ModLinea[]; key?: string } | null>(null)
  const [armandoPromo, setArmandoPromo] = useState<{ promo: ProductoMenu; inicial?: ModLinea[][]; key?: string } | null>(null)
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [direccion, setDireccion] = useState('')
  const [notas, setNotas] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [listo, setListo] = useState<{ numero: number; total: number } | null>(null)
  const [pending, startTransition] = useTransition()
  const [aviso, setAviso] = useState<string | null>(null)
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const claveCarrito = `carta-carrito-${mesa ?? 'whatsapp'}`
  const cargado = useRef(false)

  // El carrito sobrevive a una recarga de la página (sólo en este celular).
  useEffect(() => {
    try {
      const guardado = localStorage.getItem(claveCarrito)
      if (guardado) {
        const lineas = JSON.parse(guardado) as Linea[]
        // Se lee después de hidratar: en el servidor no hay localStorage.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        if (Array.isArray(lineas)) setCarrito(lineas.filter(l => productos.some(p => p.id === l.producto_id)))
      }
    } catch {}
    cargado.current = true
  }, [claveCarrito, productos])

  useEffect(() => {
    if (!cargado.current) return
    try {
      if (carrito.length) localStorage.setItem(claveCarrito, JSON.stringify(carrito))
      else localStorage.removeItem(claveCarrito)
    } catch {}
  }, [carrito, claveCarrito])

  function avisar(texto: string) {
    setAviso(texto)
    if (avisoTimer.current) clearTimeout(avisoTimer.current)
    avisoTimer.current = setTimeout(() => setAviso(null), 2200)
  }

  const total = useMemo(() => carrito.reduce((a, l) => a + l.precio * l.cantidad, 0), [carrito])
  const unidades = useMemo(() => carrito.reduce((a, l) => a + l.cantidad, 0), [carrito])

  function abrirDetalle(p: ProductoMenu) {
    const tams = tamanosDe(p.categoria).filter(t => precioDe(p, t) != null)
    setTamanoDet(tams[0] ?? 'simple')
    setDetalle(p)
  }

  function keyMods(mods: ModLinea[]) {
    return mods.map(m => `${m.accion}:${m.insumo_id}:${m.cobrar ? 1 : 0}`).sort().join('|')
  }

  function pushLinea(linea: Omit<Linea, 'key'> & { key?: string }) {
    // Misma clave = mismo producto armado igual: se suma la cantidad en vez de repetir la fila.
    const key = linea.key ?? `${linea.producto_id}-${linea.tamano}-${keyMods(linea.mods)}`
    setCarrito(prev => {
      const hit = prev.find(l => l.key === key)
      if (hit) return prev.map(l => (l.key === key ? { ...l, cantidad: Math.min(99, l.cantidad + 1) } : l))
      return [...prev, { ...linea, key }]
    })
  }

  function unidadesDe(promoId: string): UnidadPromoVista[] {
    return (promos[promoId] ?? []).flatMap(it => {
      const prod = productos.find(x => x.id === it.producto_id)
      return prod ? Array.from({ length: it.cantidad }, () => ({ producto: prod, tamano: it.tamano })) : []
    })
  }

  function confirmarPromo(promo: ProductoMenu, comps: ModLinea[][], keyEditada?: string) {
    const extra = comps.reduce((a, m) => a + precioMods(m), 0)
    const unidades = unidadesDe(promo.id)
    const resumen = comps
      .map((m, i) => {
        const r = resumenMods(m)
        if (!r || !unidades[i]) return null
        const prod = unidades[i].producto
        const iguales = unidades.filter(u => u.producto.id === prod.id).length
        const nro = unidades.slice(0, i + 1).filter(u => u.producto.id === prod.id).length
        return `${prod.nombre}${iguales > 1 ? ` ${nro}` : ''}: ${r}`
      })
      .filter(Boolean)
      .join(' / ')
    const key = `${promo.id}-simple-${comps.map(keyMods).join('/')}`
    const linea: Linea = {
      key,
      producto_id: promo.id,
      nombre: promo.nombre,
      categoria: promo.categoria,
      tamano: 'simple',
      precio: promo.precio_simple + extra,
      cantidad: 1,
      mods: [],
      mods_resumen: resumen,
      extra,
      componentes: comps,
    }
    setCarrito(prev => {
      const editada = keyEditada ? prev.find(l => l.key === keyEditada) : undefined
      const resto = editada ? prev.filter(l => l.key !== keyEditada) : prev
      const cant = editada?.cantidad ?? 1
      const igual = resto.find(l => l.key === key)
      if (igual) return resto.map(l => (l.key === key ? { ...l, cantidad: Math.min(99, l.cantidad + cant) } : l))
      if (editada) return prev.map(l => (l.key === keyEditada ? { ...linea, cantidad: cant } : l))
      return [...prev, linea]
    })
    setArmandoPromo(null)
    setError(null)
    if (keyEditada) setAbierto(true)
    else avisar(`${promo.nombre} agregada al carrito`)
  }

  function agregar(p: ProductoMenu, tamano: Tamano, mods: ModLinea[] = []) {
    if (p.categoria === 'promo') {
      setDetalle(null)
      setArmandoPromo({ promo: p })
      return
    }
    const precioBase = precioDe(p, tamano)
    if (precioBase == null) return
    const extra = precioMods(mods)
    const resumen = resumenMods(mods)
    pushLinea({
      producto_id: p.id,
      nombre: p.nombre,
      categoria: p.categoria,
      tamano,
      precio: precioBase + extra,
      cantidad: 1,
      mods,
      mods_resumen: resumen,
      extra,
    })
    setDetalle(null)
    setEditando(null)
    setError(null)
    avisar(`${p.nombre} agregado al carrito`)
  }

  function confirmarEdicion(mods: ModLinea[]) {
    if (!editando) return
    if (editando.key) {
      const precioBase = precioDe(editando.producto, editando.tamano)
      if (precioBase == null) return
      const extra = precioMods(mods)
      const resumen = resumenMods(mods)
      const nuevaKey = `${editando.producto.id}-${editando.tamano}-${keyMods(mods)}`
      setCarrito(prev => {
        const editada = prev.find(l => l.key === editando.key)
        if (!editada) return prev
        const igual = prev.find(l => l.key === nuevaKey && l.key !== editando.key)
        // Si quedó igual a otra fila del carrito, se juntan.
        if (igual) {
          return prev
            .filter(l => l.key !== editando.key)
            .map(l => (l.key === nuevaKey ? { ...l, cantidad: Math.min(99, l.cantidad + editada.cantidad) } : l))
        }
        return prev.map(l => (l.key === editando.key
          ? { ...l, key: nuevaKey, precio: precioBase + extra, mods, mods_resumen: resumen, extra }
          : l))
      })
      setEditando(null)
      setAbierto(true)
      return
    }
    agregar(editando.producto, editando.tamano, mods)
  }

  function setCant(key: string, cantidad: number) {
    setCarrito(prev => {
      if (cantidad < 1) return prev.filter(l => l.key !== key)
      return prev.map(l => (l.key === key ? { ...l, cantidad } : l))
    })
  }

  function enviar() {
    setError(null)
    startTransition(async () => {
      const r = await crearPedidoCarta({
        modo,
        mesa,
        token: tokenMesa,
        nombre: nombre || null,
        telefono: telefono || null,
        direccion: direccion || null,
        notas: notas || null,
        items: carrito.map(l => ({
          producto_id: l.producto_id,
          tamano: l.tamano,
          cantidad: l.cantidad,
          mods: l.mods.map(m => ({ insumo_id: m.insumo_id, accion: m.accion })),
          componentes: l.componentes?.map(m => ({ mods: m.map(x => ({ insumo_id: x.insumo_id, accion: x.accion })) })),
        })),
      })
      if (!r.ok) {
        setError(r.error ?? 'No se pudo enviar el pedido.')
        return
      }
      setListo({ numero: r.numero, total: r.total })
      setCarrito([])
      setAbierto(false)
      if (r.waUrl) window.open(r.waUrl, '_blank', 'noopener,noreferrer')
    })
  }

  const capasDet = detalle
    ? capasPreview(recetas[detalle.id] ?? [], tamanoDet, detalle.categoria)
    : []

  const catActiva = categorias.includes(filtro) ? filtro : (categorias[0] ?? '')
  const itemsFiltro = productos.filter(p => p.categoria === catActiva)
  const esDestacado = esDestacadoCat(catActiva)
  const promoDet = detalle && detalle.categoria === 'promo' ? (promos[detalle.id] ?? []) : null

  return (
    <>
      <CartaNav
        categorias={categorias.map(c => ({ id: c, label: CATEGORIAS[c]?.label ?? c }))}
        activa={catActiva}
        onChange={setFiltro}
      />

      <div className={`relative max-w-xl mx-auto px-4 ${unidades > 0 ? 'pb-28' : 'pb-16'}`}>
        <section key={catActiva} className="anim-fade-up">
          <h2 className="font-display text-xl font-bold tracking-tight mb-4 flex items-baseline gap-3">
            <span>{CATEGORIAS[catActiva]?.label ?? catActiva}</span>
            <span className="flex-1 h-px bg-[var(--line-soft)]" aria-hidden />
            <span className="text-xs font-medium text-[var(--ink-mute)] tabular">{itemsFiltro.length}</span>
          </h2>

          <ul className={esDestacado ? 'space-y-5' : 'space-y-3'}>
            {itemsFiltro.map(p => {
              const img = imagenCarta(p.id, p.categoria, p.nombre)
              const tamanos = tamanosDe(p.categoria).filter(t => precioDe(p, t) != null)
              const desde = Math.min(...tamanos.map(t => precioDe(p, t)!))

                  if (esDestacado) {
                    const promo = p.categoria === 'promo' ? promos[p.id] : null
                    const promoNombres = promo
                      ? promo
                        .map(it => {
                          const n = productos.find(x => x.id === it.producto_id)?.nombre
                          return n ? (it.cantidad > 1 ? `${it.cantidad} ${n}` : n) : null
                        })
                        .filter(Boolean)
                        .join(' · ')
                      : null
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => abrirDetalle(p)}
                          className="w-full text-left group overflow-hidden rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] hover:border-[var(--gold)]/35 transition-colors"
                        >
                          <div className="relative aspect-[16/10] overflow-hidden">
                            <Image
                              src={img}
                              alt={p.nombre}
                              fill
                              sizes="(max-width: 640px) 100vw, 560px"
                              className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-[var(--char)] via-[var(--char)]/20 to-transparent" />
                            {p.categoria === 'promo' && (
                              <span className="absolute top-3 left-3 chip chip-ember border-0">Promo del día</span>
                            )}
                            <div className="absolute bottom-0 left-0 right-0 p-4">
                              <p className="font-display text-[1.35rem] font-bold leading-tight drop-shadow">{p.nombre}</p>
                              <p className="text-[13px] text-[var(--ink-soft)] mt-1 line-clamp-2">
                                {promoNombres || p.descripcion}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-3 px-4 py-3">
                            <p className="text-sm text-[var(--ink-soft)]">
                              {p.categoria === 'promo' ? (
                                <span className="text-[var(--gold)] font-semibold tabular">{pesos(desde)}</span>
                              ) : (
                                <>desde <span className="text-[var(--gold)] font-semibold tabular">{pesos(desde)}</span></>
                              )}
                            </p>
                            <span className="btn btn-sm btn-ember pointer-events-none">
                              {p.categoria === 'promo' ? 'Ver promo' : 'Ver · pedir'}
                            </span>
                          </div>
                        </button>
                      </li>
                    )
                  }

              return (
                <li
                  key={p.id}
                  className="flex gap-3 rounded-xl border border-[var(--line-soft)] bg-[var(--surface)]/80 p-2.5"
                >
                  <button
                    type="button"
                    onClick={() => abrirDetalle(p)}
                    className="relative w-[72px] h-[72px] shrink-0 rounded-lg overflow-hidden"
                  >
                    <Image src={img} alt="" fill sizes="72px" className="object-cover" />
                  </button>
                  <div className="flex-1 min-w-0 flex flex-col justify-center gap-1.5">
                    <button type="button" onClick={() => abrirDetalle(p)} className="text-left">
                      <p className="font-display text-[15px] font-semibold leading-snug">{p.nombre}</p>
                      {p.descripcion && (
                        <p className="text-[12px] text-[var(--ink-soft)] line-clamp-2 mt-0.5">{p.descripcion}</p>
                      )}
                    </button>
                    <div className="flex flex-wrap gap-1.5">
                      {tamanos.map(t => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => agregar(p, t)}
                          className="btn btn-sm py-1 text-[11px] btn-ember"
                        >
                          {tamanos.length > 1 ? `${labelTamano(p.categoria, t)} · ` : ''}
                          {pesos(precioDe(p, t)!)}
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      </div>

      {/* Detalle tipo menú / despiece */}
      {detalle && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/55" onClick={() => setDetalle(null)}>
          <div
            className="card w-full max-w-lg rounded-b-none sm:rounded-b-xl max-h-[92vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="relative aspect-[16/10] overflow-hidden">
              <Image
                src={imagenCarta(detalle.id, detalle.categoria, detalle.nombre)}
                alt={detalle.nombre}
                fill
                sizes="560px"
                className="object-cover"
                priority
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[var(--char)] via-transparent to-black/20" />
              <button
                type="button"
                onClick={() => setDetalle(null)}
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/45 text-white text-xl leading-none"
                aria-label="Cerrar"
              >
                ×
              </button>
              <div className="absolute bottom-0 left-0 right-0 p-5">
                <p className="eyebrow text-[var(--gold)]">{CATEGORIAS[detalle.categoria]?.label}</p>
                <h2 className="font-display text-2xl font-bold mt-1">{detalle.nombre}</h2>
              </div>
            </div>

            <div className="px-5 py-4 space-y-4">
              {detalle.descripcion && (
                <p className="text-sm text-[var(--ink-soft)] leading-relaxed">{detalle.descripcion}</p>
              )}

              {promoDet && promoDet.length > 0 && (
                <div className="rounded-xl border border-[var(--gold)]/25 bg-[var(--gold)]/8 px-4 py-3 space-y-2.5">
                  <p className="eyebrow text-[var(--gold)]">Lo que incluye</p>
                  <ul className="space-y-2">
                    {promoDet.map((it, i) => {
                      const p = productos.find(x => x.id === it.producto_id)
                      if (!p) return null
                      return (
                        <li key={`${it.producto_id}-${i}`} className="flex items-center gap-3">
                          <div className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0">
                            <Image src={imagenCarta(p.id, p.categoria, p.nombre)} alt="" fill sizes="48px" className="object-cover" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{p.nombre}</p>
                            <p className="text-[11px] text-[var(--ink-soft)]">
                              {labelTamano(p.categoria, it.tamano)}
                              {it.cantidad > 1 ? ` · ×${it.cantidad}` : ''}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  <p className="text-xs text-[var(--ink-soft)]">
                    Después podés sacar o agregar en cada hamburguesa o pizza. Precio de la promo: {pesos(detalle.precio_simple)}.
                  </p>
                </div>
              )}

              {esEditableCarta(detalle.categoria) && capasDet.length > 0 && (
                <div className="rounded-xl border border-[var(--line-soft)] bg-black/20 p-3">
                  <p className="eyebrow mb-2 text-center">Cómo va armada</p>
                  <div className="flex flex-col max-w-sm mx-auto">
                    {capasDet.map((c, idx) => (
                      <CapaFila
                        key={`${c.capa}-${idx}`}
                        capa={c.capa}
                        etiqueta={c.etiqueta}
                        first={idx === 0}
                        overlap={detalle.categoria === 'pizzita' ? -8 : -12}
                      />
                    ))}
                  </div>
                </div>
              )}

              {detalle.categoria !== 'promo' && (
                <div>
                  <p className="eyebrow mb-2">Elegí tamaño</p>
                  <div className="flex gap-1 bg-[var(--char)] border border-[var(--line-soft)] rounded-xl p-1">
                    {tamanosDe(detalle.categoria).filter(t => precioDe(detalle, t) != null).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTamanoDet(t)}
                        className={`flex-1 py-2.5 rounded-lg text-xs font-semibold transition-colors ${
                          tamanoDet === t
                            ? 'bg-[var(--gold)] text-[var(--void)]'
                            : 'text-[var(--ink-soft)] hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="block">{labelTamano(detalle.categoria, t)}</span>
                        <span className="block tabular mt-0.5 text-[13px]">{pesos(precioDe(detalle, t)!)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                {esEditableCarta(detalle.categoria) && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditando({ producto: detalle, tamano: tamanoDet })
                      setDetalle(null)
                    }}
                    className="btn w-full py-3 text-base"
                  >
                    {detalle.categoria === 'pizzita' ? 'Editar (sin / toppings)' : 'Editar (sin / extras)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => agregar(detalle, tamanoDet)}
                  className="btn btn-ember w-full py-3 text-base"
                >
                  {detalle.categoria === 'promo'
                    ? `Armar promo · ${pesos(detalle.precio_simple)}`
                    : esEditableCarta(detalle.categoria)
                      ? `Agregar así · ${pesos(precioDe(detalle, tamanoDet)!)}`
                      : `Agregar · ${pesos(precioDe(detalle, tamanoDet)!)}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {armandoPromo && (
        <PromoArmar
          promo={armandoPromo.promo}
          unidades={unidadesDe(armandoPromo.promo.id)}
          recetas={recetas}
          agregadosHamburguesa={agregadosHamburguesa}
          agregadosPizzita={agregadosPizzita}
          modoCliente
          inicial={armandoPromo.inicial}
          confirmarLabel={armandoPromo.key ? 'Guardar cambios' : 'Agregar al pedido'}
          onClose={() => {
            const key = armandoPromo.key
            setArmandoPromo(null)
            if (key) setAbierto(true)
          }}
          onDone={comps => confirmarPromo(armandoPromo.promo, comps, armandoPromo.key)}
        />
      )}

      {editando && editando.producto.categoria === 'hamburguesa' && (
        <EditorHamburguesa
          producto={editando.producto}
          tamano={editando.tamano}
          receta={recetas[editando.producto.id] ?? []}
          agregados={agregadosHamburguesa}
          inicial={editando.inicial}
          modoCliente
          confirmarLabel={editando.key ? 'Guardar cambios' : 'Agregar al pedido'}
          onClose={() => {
            const prod = editando.producto
            const key = editando.key
            setEditando(null)
            if (!key) setDetalle(prod)
          }}
          onConfirm={confirmarEdicion}
        />
      )}

      {editando && editando.producto.categoria === 'pizzita' && (
        <EditorPizzita
          producto={editando.producto}
          tamano={editando.tamano}
          receta={recetas[editando.producto.id] ?? []}
          agregados={agregadosPizzita}
          inicial={editando.inicial}
          modoCliente
          confirmarLabel={editando.key ? 'Guardar cambios' : 'Agregar al pedido'}
          onClose={() => {
            const prod = editando.producto
            const key = editando.key
            setEditando(null)
            if (!key) setDetalle(prod)
          }}
          onConfirm={confirmarEdicion}
        />
      )}

      {aviso && (
        <div
          role="status"
          className="fixed inset-x-0 z-30 px-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] pointer-events-none anim-fade-up"
        >
          <div className="mx-auto max-w-xl flex items-center gap-3 rounded-xl border border-[var(--ok)]/30 bg-[var(--char)] px-4 py-2.5 text-sm shadow-[0_10px_30px_rgba(0,0,0,0.4)] pointer-events-auto">
            <span className="text-[var(--ok)] font-bold">✓</span>
            <span className="flex-1 min-w-0 truncate">{aviso}</span>
            <button type="button" className="link text-xs shrink-0" onClick={() => { setAviso(null); setAbierto(true) }}>
              Ver carrito
            </button>
          </div>
        </div>
      )}

      {unidades > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={() => setAbierto(true)}
            className="mx-auto max-w-xl w-full flex items-center justify-between gap-3 rounded-2xl bg-[var(--ember)] text-[var(--ink)] px-5 py-3.5 shadow-[0_10px_40px_rgba(0,0,0,0.45)] font-semibold text-sm"
          >
            <span className="chip bg-black/20 text-[var(--ink)] border-0">{unidades}</span>
            <span className="flex-1 text-left">Ver carrito</span>
            <span className="tabular">{pesos(total)}</span>
          </button>
        </div>
      )}

      {abierto && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/45" onClick={() => setAbierto(false)}>
          <div
            className="card w-full max-w-lg rounded-b-none sm:rounded-b-xl max-h-[88vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
              <div>
                <h2 className="font-display text-lg font-semibold">
                  {modo === 'mesa' ? `Tu carrito · Mesa ${mesa}` : 'Tu carrito'}
                </h2>
                <p className="text-xs text-[var(--ink-soft)] mt-0.5">
                  {modo === 'mesa'
                    ? 'Armá todo lo que quieras y envialo junto. Después podés seguir pidiendo.'
                    : 'Armá todo el pedido y envialo junto por WhatsApp.'}
                </p>
              </div>
              <button type="button" onClick={() => setAbierto(false)} className="text-[var(--ink-soft)] text-xl px-1" aria-label="Cerrar">×</button>
            </div>

            <div className="px-5 pb-5 space-y-4">
              {carrito.length === 0 ? (
                <p className="text-sm text-[var(--ink-soft)] py-4 text-center">Todavía no agregaste nada.</p>
              ) : (
                <ul className="space-y-2">
                  {carrito.map(l => {
                    const prod = productos.find(p => p.id === l.producto_id)
                    return (
                      <li key={l.key} className="flex items-start gap-2 text-sm">
                        <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 mt-0.5">
                          <Image src={imagenCarta(l.producto_id, l.categoria, l.nombre)} alt="" fill sizes="44px" className="object-cover" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{l.nombre}</p>
                          <p className="text-[11px] text-[var(--ink-soft)]">
                            {labelTamano(l.categoria, l.tamano)} · {pesos(l.precio)}
                          </p>
                          {l.mods_resumen && (
                            <p className="text-[11px] text-[var(--gold)] mt-0.5 break-words">{l.mods_resumen}</p>
                          )}
                          {prod && esEditableCarta(l.categoria) && (
                            <button
                              type="button"
                              className="text-[11px] link mt-1"
                              onClick={() => {
                                setAbierto(false)
                                setEditando({ producto: prod, tamano: l.tamano, inicial: l.mods, key: l.key })
                              }}
                            >
                              Editar
                            </button>
                          )}
                          {prod && l.categoria === 'promo' && (
                            <button
                              type="button"
                              className="text-[11px] link mt-1"
                              onClick={() => {
                                setAbierto(false)
                                setArmandoPromo({ promo: prod, inicial: l.componentes, key: l.key })
                              }}
                            >
                              Editar
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" className="btn btn-sm px-2" onClick={() => setCant(l.key, l.cantidad - 1)}>−</button>
                          <span className="w-6 text-center tabular font-semibold">{l.cantidad}</span>
                          <button type="button" className="btn btn-sm px-2" onClick={() => setCant(l.key, l.cantidad + 1)}>+</button>
                        </div>
                        <span className="tabular w-16 text-right font-semibold shrink-0">{pesos(l.precio * l.cantidad)}</span>
                      </li>
                    )
                  })}
                </ul>
              )}

              {modo === 'whatsapp' && (
                <div className="space-y-2.5 border-t border-[var(--line-soft)] pt-3">
                  <input className="input" placeholder="Tu nombre" value={nombre} onChange={e => setNombre(e.target.value)} />
                  <input className="input" placeholder="WhatsApp (ej. 3815123456)" inputMode="tel" value={telefono} onChange={e => setTelefono(e.target.value)} />
                  <input className="input" placeholder="Dirección (delivery) o vacío = retiro" value={direccion} onChange={e => setDireccion(e.target.value)} />
                </div>
              )}

              <textarea
                className="input min-h-[72px]"
                placeholder="Notas (sin cebolla, punto de carne…)"
                value={notas}
                onChange={e => setNotas(e.target.value)}
              />

              {cerrada && <p className="text-[var(--warn)] text-sm font-medium">{cerrada}</p>}
              {modo === 'whatsapp' && !whatsappConfigurado && (
                <p className="text-[var(--ink-soft)] text-xs">Por ahora los pedidos por WhatsApp no están disponibles. Pedí desde tu mesa o en el mostrador.</p>
              )}
              {error && <p className="text-[var(--danger)] text-xs" role="alert">{error}</p>}

              <div className="space-y-1 pt-1 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[var(--ink-soft)]">Este pedido</span>
                  <span className="font-display text-xl font-bold tabular">{pesos(total)}</span>
                </div>
                {modo === 'mesa' && totalMesa > 0 && (
                  <>
                    <div className="flex items-center justify-between gap-3 text-[var(--ink-soft)]">
                      <span>Ya pedido en la mesa</span>
                      <span className="tabular">{pesos(totalMesa)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[var(--ink-soft)]">Cuenta de la mesa</span>
                      <span className="tabular font-semibold text-[var(--gold)]">{pesos(totalMesa + total)}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row gap-2">
                <button type="button" onClick={() => setAbierto(false)} className="btn flex-1">
                  Seguir agregando
                </button>
                <button
                  type="button"
                  disabled={pending || carrito.length === 0 || !!cerrada || (modo === 'whatsapp' && !whatsappConfigurado)}
                  onClick={enviar}
                  className="btn btn-ember flex-1"
                >
                  {pending
                    ? 'Enviando…'
                    : modo === 'mesa'
                      ? `Enviar pedido · ${unidades} ${unidades === 1 ? 'producto' : 'productos'}`
                      : 'Enviar y abrir WhatsApp'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {listo && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 px-4">
          <div className="card w-full max-w-md p-6 text-center space-y-3 anim-fade-up">
            <p className="eyebrow text-[var(--ok)]">Pedido enviado</p>
            <p className="font-display text-3xl font-bold">#{listo.numero}</p>
            <p className="text-[var(--ink-soft)] text-sm">
              {modo === 'mesa'
                ? `Mesa ${mesa}: tu pedido ya llegó al local. Si querés algo más, armá otro carrito y se suma a la cuenta de la mesa.`
                : 'Se abrió WhatsApp con tu pedido. En el local aparece como pendiente hasta confirmar el pago.'}
            </p>
            <p className="font-display text-xl font-semibold tabular text-[var(--gold)]">{pesos(listo.total)}</p>
            <button type="button" className="btn btn-primary w-full" onClick={() => setListo(null)}>
              {modo === 'mesa' ? 'Pedir algo más' : 'Volver a la carta'}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
