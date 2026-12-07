'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { anularCompra, crearCompra, editarCompra, marcarPagada, recibirCompra } from '@/app/actions/compras'
import { guardarInsumo } from '@/app/actions/stock'
import { CATEGORIAS_INSUMO, MEDIOS_PAGO, UNIDADES_COMPRA, UNIDADES_STOCK } from '@/lib/catalogo'
import { cantidad, fechaHora, num, pesos } from '@/lib/formato'
import { Campo, MensajeError, Modal } from '@/components/ui'
import ConfirmModal from '@/components/ConfirmModal'
import { cantidadSugerida, hayQueReponer } from '@/lib/compras-sugeridas'

export interface ItemCompra {
  id: string
  insumo_id: string
  nombre: string
  unidad: string
  unidad_compra: string
  equivalencia: number
  cantidad_pedida: number
  cantidad_recibida: number | null
  precio: number
}

export interface CompraFila {
  id: string
  numero: number
  estado: 'pedida' | 'recibida' | 'cancelada'
  pedida_en: string
  recibida_en: string | null
  total: number
  pagada: boolean
  medio_pago: string | null
  comprobante: string | null
  notas: string | null
  proveedor_id: string
  proveedor: string
  proveedor_telefono: string | null
  proveedor_contacto: string | null
  demora_prometida_horas: number | null
  horas: number
  items: ItemCompra[]
}

export interface DatosFormCompra {
  proveedores: {
    id: string
    nombre: string
    telefono: string | null
    contacto: string | null
    dias_entrega: string | null
    demora_prometida_horas: number | null
    pedido_minimo: number | null
    condicion_pago: string | null
  }[]
  insumos: {
    id: string
    nombre: string
    categoria: string
    unidad: string
    unidad_compra: string
    equivalencia: number
    stock_actual: number
    stock_minimo: number
    costo_unitario: number
    en_camino: number
    consumo_diario: number
  }[]
  precios: { proveedor_id: string; insumo_id: string; precio: number; fecha: string }[]
}

export default function Compras({
  compras,
  filtro,
  abrirNueva,
  proveedorInicial,
  sugerir = false,
  verId,
  form,
}: {
  compras: CompraFila[]
  filtro: string
  abrirNueva: boolean
  proveedorInicial: string | null
  /** Abrir la compra nueva con lo que hay que reponer de ese proveedor */
  sugerir?: boolean
  verId: string | null
  form: DatosFormCompra
}) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [lista, setLista] = useState(compras)
  const [nueva, setNueva] = useState(abrirNueva)
  const [abierta, setAbierta] = useState<string | null>(verId)
  const [anulando, setAnulando] = useState<CompraFila | null>(null)
  const [editandoCompra, setEditandoCompra] = useState<CompraFila | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; wa?: string | null } | null>(null)

  // Si el servidor manda datos nuevos (router.refresh / cambio de URL), se reemplaza lo local.
  const [previo, setPrevio] = useState({ compras, abrirNueva })
  if (previo.compras !== compras || previo.abrirNueva !== abrirNueva) {
    setPrevio({ compras, abrirNueva })
    if (previo.compras !== compras) setLista(compras)
    if (previo.abrirNueva !== abrirNueva) setNueva(abrirNueva)
  }

  function irA(f: string) {
    const p = new URLSearchParams(params.toString())
    p.delete('nueva')
    p.delete('ver')
    if (f === 'todas') p.delete('filtro')
    else p.set('filtro', f)
    router.push(`${pathname}?${p.toString()}`)
  }

  function cerrarNueva() {
    setNueva(false)
    if (params.get('nueva')) {
      const p = new URLSearchParams(params.toString())
      p.delete('nueva')
      p.delete('proveedor')
      router.replace(`${pathname}?${p.toString()}`)
    }
  }

  async function sumarAlStock(c: CompraFila) {
    const r = await recibirCompra(
      c.id,
      c.items.map(i => ({ id: i.id, cantidad_recibida: i.cantidad_pedida, precio: i.precio })),
      null,
      { pagada: c.pagada, medio_pago: c.medio_pago },
    )
    setAviso({ texto: r.error ?? `Compra #${c.numero} sumada al stock.` })
    router.refresh()
  }

  async function togglePagada(c: CompraFila) {
    const next = !c.pagada
    setLista(prev => prev.map(x => x.id === c.id ? { ...x, pagada: next, medio_pago: next ? x.medio_pago : null } : x))
    const r = await marcarPagada(c.id, next, null)
    if (r.error) {
      setLista(prev => prev.map(x => x.id === c.id ? { ...x, pagada: c.pagada, medio_pago: c.medio_pago } : x))
      setAviso({ texto: r.error })
      return
    }
    router.refresh()
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex gap-1 bg-[var(--paper-card)] border border-[var(--paper-line)] rounded-lg p-1">
          {([
            ['no_pagado', 'No pagado', filtro === 'no_pagado' || filtro === 'sin_pagar'],
          ] as const).map(([v, l, activo]) => (
            <button
              key={v}
              onClick={() => irA(activo ? 'todas' : v)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold border ${
                activo
                  ? 'bg-[var(--gold)]/15 text-[var(--gold)] border-[var(--gold)]/45'
                  : 'text-[var(--ink-soft)] border-transparent hover:text-[var(--gold)]'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <Link href="/compras?nueva=1" className="btn btn-primary">+ Nueva compra</Link>
      </div>

      {aviso && (
        <div className={`card px-4 py-3.5 text-sm flex flex-wrap items-center justify-between gap-3 ${
          aviso.wa ? 'bg-[var(--ok-bg)] border-[var(--ok)]/35' : 'bg-[var(--ok-bg)] border-[var(--ok)]/30'
        }`}>
          <div>
            <p className="font-medium text-[var(--ink)]">{aviso.texto}</p>
            {aviso.wa && <p className="text-xs text-[var(--ink-soft)] mt-0.5">El stock ya incluye esta compra.</p>}
          </div>
          <div className="flex gap-2 items-center">
            {aviso.wa && (
              <a href={aviso.wa} target="_blank" rel="noopener noreferrer" className="btn btn-sm btn-ember">
                Abrir WhatsApp
              </a>
            )}
            <button onClick={() => setAviso(null)} aria-label="Cerrar aviso" className="px-1 text-[var(--ink-soft)]">×</button>
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        {lista.length === 0 ? (
          <p className="px-6 py-10 text-center sub">No hay compras para mostrar.</p>
        ) : (
          <ul className="divide-y divide-[var(--paper-line)]">
            {lista.map(c => {
              return (
                <li key={c.id} className={c.estado === 'cancelada' ? 'opacity-55' : ''}>
                  <div className="px-4 md:px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button onClick={() => setAbierta(abierta === c.id ? null : c.id)} className="flex-1 min-w-[230px] text-left">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs text-[var(--ink-soft)] tabular">#{c.numero}</span>
                        <span className={`text-sm font-semibold ${c.pagada ? 'line-through text-[var(--ink-soft)]' : ''}`}>{c.proveedor}</span>
                        <span className="text-xs text-[var(--ink-soft)]">· {fechaHora(c.pedida_en)}</span>
                      </div>
                      <p className="text-xs text-[var(--ink-soft)] mt-0.5 line-clamp-1">
                        {c.items.map(i => `${num(i.cantidad_pedida)} ${i.unidad_compra} ${i.nombre}`).join(', ')}
                      </p>
                    </button>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {c.estado === 'cancelada' && <span className="chip chip-danger">Anulada</span>}
                      {c.estado === 'recibida' && (
                        <button
                          onClick={() => togglePagada(c)}
                          className={`chip ${c.pagada ? 'chip-ok line-through' : 'chip-danger'} cursor-pointer`}
                          title={c.pagada ? 'Marcar como sin pagar' : 'Marcar como pagada'}
                        >
                          {c.pagada ? 'Pagada' : 'No pagado'}
                        </button>
                      )}
                    </div>
                    <span className={`text-sm font-semibold tabular w-24 text-right ${c.pagada ? 'line-through text-[var(--ink-soft)]' : ''}`}>{pesos(c.total)}</span>
                    <div className="flex gap-1.5">
                      {c.estado === 'pedida' && (
                        <button onClick={() => sumarAlStock(c)} className="btn btn-sm btn-primary">Sumar al stock</button>
                      )}
                    </div>
                  </div>

                  {abierta === c.id && (
                    <div className="px-4 md:px-5 pb-4 bg-[var(--paper)]/60">
                      <table className="tabla mt-2">
                        <thead>
                          <tr><th>Insumo</th><th className="num">Cantidad</th><th className="num">Precio</th><th className="num">Subtotal</th></tr>
                        </thead>
                        <tbody>
                          {c.items.map(i => (
                            <tr key={i.id}>
                              <td>
                                <Link href={`/stock/${i.insumo_id}`} className="hover:underline">{i.nombre}</Link>
                                {i.equivalencia !== 1 && (
                                  <span className="text-[11px] text-[var(--ink-soft)]"> · {cantidad(i.cantidad_pedida * i.equivalencia, i.unidad)}</span>
                                )}
                              </td>
                              <td className="num tabular">{num(i.cantidad_pedida)} {i.unidad_compra}</td>
                              <td className="num tabular">{pesos(i.precio)}</td>
                              <td className="num tabular">{pesos(i.cantidad_pedida * i.precio)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="flex flex-wrap justify-between gap-3 mt-3 text-xs text-[var(--ink-soft)]">
                        <div className="space-y-0.5">
                          {c.recibida_en && <p>Cargada: {fechaHora(c.recibida_en)}</p>}
                          {c.medio_pago && <p>Pago: {MEDIOS_PAGO[c.medio_pago] ?? c.medio_pago}</p>}
                          {c.comprobante && <p>Comprobante: {c.comprobante}</p>}
                          {c.notas && <p>Notas: {c.notas}</p>}
                        </div>
                        {c.estado !== 'cancelada' && (
                          <div className="flex gap-4">
                            <button onClick={() => setEditandoCompra(c)} className="link">Editar compra</button>
                            <button onClick={() => setAnulando(c)} className="text-[var(--danger)] hover:underline">Anular compra</button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {nueva && (
        <NuevaCompraModal
          form={form}
          proveedorInicial={proveedorInicial}
          sugerirInicial={sugerir}
          onClose={cerrarNueva}
          onSaved={(texto, wa) => { cerrarNueva(); setAviso({ texto, wa }); router.refresh() }}
        />
      )}
      {editandoCompra && (
        <NuevaCompraModal
          form={form}
          proveedorInicial={editandoCompra.proveedor_id}
          editar={editandoCompra}
          onClose={() => setEditandoCompra(null)}
          onSaved={texto => { setEditandoCompra(null); setAviso({ texto }); router.refresh() }}
        />
      )}
      <ConfirmModal
        open={!!anulando}
        title={`¿Anular la compra #${anulando?.numero}?`}
        description="Se descuenta del stock lo que había sumado esta compra."
        confirmLabel="Anular"
        danger
        onCancel={() => setAnulando(null)}
        onConfirm={async () => {
          const c = anulando
          setAnulando(null)
          if (!c) return
          const r = await anularCompra(c.id)
          setAviso({ texto: r.error ?? `Compra #${c.numero} anulada.` })
          router.refresh()
        }}
      />
    </div>
  )
}

interface InsumoNuevo {
  categoria: string
  unidad: string
  unidad_compra: string
  equivalencia: string
}

interface LineaForm {
  key: string
  insumo_id: string
  texto: string
  cantidad: string
  precio: string
  nuevo: InsumoNuevo | null
}

function lineaVacia(): LineaForm {
  return { key: crypto.randomUUID(), insumo_id: '', texto: '', cantidad: '', precio: '', nuevo: null }
}

function categoriaPara(nombre: string): string {
  const n = nombre.toLowerCase()
  if (/queso|muzza|cheddar|lácteo|lacteo|leche|crema/.test(n)) return 'Lácteos y quesos'
  if (/jamón|jamon|fiambre|salame|panceta/.test(n)) return 'Fiambres'
  if (/carne|pollo|vacío|vacio/.test(n)) return 'Carnes'
  if (/\bpan\b|masa|bollo/.test(n)) return 'Panificados'
  if (/tomate|cebolla|lechuga|verdura/.test(n)) return 'Verduras'
  if (/coca|gaseosa|agua|cerveza|bebida/.test(n)) return 'Bebidas'
  return 'Otros'
}

function unidadesPara(compra: string): { unidad: string; equivalencia: string } {
  if (compra === 'kg') return { unidad: 'g', equivalencia: '1000' }
  if (compra === 'litro') return { unidad: 'ml', equivalencia: '1000' }
  if (compra === 'docena') return { unidad: 'unidad', equivalencia: '12' }
  if (compra === 'maple x30') return { unidad: 'unidad', equivalencia: '30' }
  return { unidad: 'unidad', equivalencia: '1' }
}

/** Líneas sugeridas para abrir el formulario ya armado (desde "Qué comprar"). */
function lineasSugeridasDe(form: DatosFormCompra, provId: string): LineaForm[] {
  const lista = new Set(form.precios.filter(p => p.proveedor_id === provId).map(p => p.insumo_id))
  return form.insumos
    .filter(i => hayQueReponer(i) && (lista.size === 0 || lista.has(i.id)))
    .map(i => {
      const p = form.precios.find(x => x.proveedor_id === provId && x.insumo_id === i.id)
      return {
        key: `sug-${i.id}`,
        insumo_id: i.id,
        texto: i.nombre,
        cantidad: String(cantidadSugerida(i)),
        precio: p ? String(p.precio) : String(Math.round(i.costo_unitario * i.equivalencia)),
        nuevo: null,
      }
    })
}

function NuevaCompraModal({
  form,
  proveedorInicial,
  sugerirInicial = false,
  editar = null,
  onClose,
  onSaved,
}: {
  form: DatosFormCompra
  proveedorInicial: string | null
  sugerirInicial?: boolean
  /** Compra existente a corregir (si estaba en el stock, se recalcula) */
  editar?: CompraFila | null
  onClose: () => void
  onSaved: (texto: string, wa: string | null) => void
}) {
  const [proveedorId, setProveedorId] = useState(proveedorInicial ?? '')
  const [catalogo, setCatalogo] = useState(form.insumos)
  const [lineas, setLineas] = useState<LineaForm[]>(() => {
    const vacia = [{ key: 'linea-inicial', insumo_id: '', texto: '', cantidad: '', precio: '', nuevo: null }]
    if (editar) {
      return editar.items.map(i => ({
        key: i.id, insumo_id: i.insumo_id, texto: i.nombre, cantidad: String(i.cantidad_recibida ?? i.cantidad_pedida), precio: String(i.precio), nuevo: null,
      }))
    }
    if (!sugerirInicial || !proveedorInicial) return vacia
    const sug = lineasSugeridasDe(form, proveedorInicial)
    return sug.length ? sug : vacia
  })
  const [pagada, setPagada] = useState(editar?.pagada ?? false)
  const [medioPago, setMedioPago] = useState(editar?.medio_pago ?? 'transferencia')
  const [comprobante, setComprobante] = useState(editar?.comprobante ?? '')
  const [notas, setNotas] = useState(editar?.notas ?? '')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const proveedor = form.proveedores.find(p => p.id === proveedorId)
  const insumosPorId = useMemo(() => new Map(catalogo.map(i => [i.id, i])), [catalogo])
  const precioDe = (prov: string, ins: string) => form.precios.find(p => p.proveedor_id === prov && p.insumo_id === ins)

  // insumos que vende este proveedor primero
  const listaProveedor = new Set(form.precios.filter(p => p.proveedor_id === proveedorId).map(p => p.insumo_id))
  const habituales = catalogo.filter(i => listaProveedor.has(i.id))

  function elegirProveedor(id: string) {
    setProveedorId(id)
    // actualiza precios sugeridos de las líneas ya cargadas
    setLineas(prev => prev.map(l => {
      const p = l.insumo_id ? precioDe(id, l.insumo_id) : undefined
      return p ? { ...l, precio: String(p.precio) } : l
    }))
  }

  function cambiarLinea(idx: number, cambios: Partial<LineaForm>) {
    setLineas(prev => prev.map((l, i) => {
      if (i !== idx) return l
      const nueva = { ...l, ...cambios }
      if (cambios.insumo_id) {
        const ins = insumosPorId.get(cambios.insumo_id)
        const p = precioDe(proveedorId, cambios.insumo_id)
        nueva.precio = p ? String(p.precio) : ins ? String(Math.round(ins.costo_unitario * ins.equivalencia)) : ''
      }
      return nueva
    }))
  }

  // Sugiere lo que hay que reponer: lo que vende este proveedor (o todo, si no tiene lista)
  function lineasSugeridas(provId: string, existentes: LineaForm[]): LineaForm[] {
    const lista = new Set(form.precios.filter(p => p.proveedor_id === provId).map(p => p.insumo_id))
    return form.insumos
      .filter(i => hayQueReponer(i) && (lista.size === 0 || lista.has(i.id)))
      .filter(i => !existentes.some(l => l.insumo_id === i.id))
      .map(i => {
        const p = precioDe(provId, i.id)
        return {
          key: crypto.randomUUID(),
          insumo_id: i.id,
          texto: i.nombre,
          cantidad: String(cantidadSugerida(i)),
          precio: p ? String(p.precio) : String(Math.round(i.costo_unitario * i.equivalencia)),
          nuevo: null,
        }
      })
  }

  function sugerir() {
    const nuevas = lineasSugeridas(proveedorId, lineas)
    setLineas(prev => [...prev.filter(l => l.insumo_id || l.nuevo), ...nuevas, ...(nuevas.length ? [] : [lineaVacia()])])
    if (nuevas.length === 0) setError(listaProveedor.size ? 'Nada de lo que vende este proveedor hace falta reponer.' : 'No hay insumos para reponer.')
    else setError(null)
  }

  const valores = lineas.map(l => ({
    ...l,
    n: Number(l.cantidad.replace(',', '.')),
    p: Number(l.precio.replace(',', '.')),
  }))
  const total = valores.reduce((acc, l) => acc + (l.n > 0 && l.p >= 0 ? l.n * l.p : 0), 0)

  function empezarNuevo(idx: number, nombre: string) {
    const base = unidadesPara('kg')
    cambiarLinea(idx, {
      insumo_id: '',
      texto: nombre.trim(),
      nuevo: { categoria: categoriaPara(nombre), unidad_compra: 'kg', ...base },
    })
  }

  async function guardar() {
    setError(null)
    if (!proveedorId) return setError('Elegí el proveedor.')
    const usadas = lineas.filter(l => l.insumo_id || l.nuevo || l.texto.trim())
    if (!usadas.length) return setError('Agregá al menos un insumo.')
    if (usadas.some(l => !l.insumo_id && !l.nuevo)) return setError(`Elegí «${usadas.find(l => !l.insumo_id && !l.nuevo)?.texto}» de la lista o crealo como insumo nuevo.`)
    if (usadas.some(l => !(Number(l.cantidad.replace(',', '.')) > 0))) return setError('Revisá las cantidades.')
    if (usadas.some(l => l.nuevo && !(Number(l.nuevo.equivalencia.replace(',', '.')) > 0))) return setError('Revisá cuánto trae cada unidad de compra.')

    setGuardando(true)
    const resueltas = usadas.map(l => ({ ...l }))
    const yaCreados = new Map<string, string>()
    for (const l of resueltas) {
      if (l.insumo_id || !l.nuevo) continue
      const nombre = l.texto.trim()
      const clave = nombre.toLowerCase()
      const previo = yaCreados.get(clave) ?? catalogo.find(i => i.nombre.toLowerCase() === clave)?.id
      if (previo) {
        l.insumo_id = previo
        l.nuevo = null
        continue
      }
      const datos = l.nuevo
      const precio = Number(l.precio.replace(',', '.'))
      const equivalencia = Number(datos.equivalencia.replace(',', '.'))
      const creado = await guardarInsumo({
        nombre,
        categoria: datos.categoria,
        unidad: datos.unidad.trim(),
        unidad_compra: datos.unidad_compra.trim(),
        equivalencia,
        stock_minimo: 0,
        costo_compra: Number.isFinite(precio) && precio >= 0 ? precio : null,
        notas: null,
        stock_inicial: 0,
      })
      if (creado.error || !creado.id) {
        setGuardando(false)
        setError(creado.error ?? 'No se pudo crear el insumo.')
        return
      }
      yaCreados.set(clave, creado.id)
      l.insumo_id = creado.id
      l.nuevo = null
      setCatalogo(prev => prev.some(i => i.id === creado.id) ? prev : [...prev, {
        id: creado.id!,
        nombre,
        categoria: datos.categoria,
        unidad: datos.unidad,
        unidad_compra: datos.unidad_compra,
        equivalencia,
        stock_actual: 0,
        stock_minimo: 0,
        costo_unitario: 0,
        en_camino: 0,
        consumo_diario: 0,
      }])
    }
    setLineas(prev => prev.map(l => resueltas.find(r => r.key === l.key) ?? l))

    if (editar) {
      const e = await editarCompra(editar.id, {
        proveedor_id: proveedorId,
        items: resueltas.map(l => ({
          insumo_id: l.insumo_id,
          cantidad: Number(l.cantidad.replace(',', '.')),
          precio: Number(l.precio.replace(',', '.')) || 0,
        })),
        pagada,
        medio_pago: pagada ? medioPago : null,
        comprobante: comprobante || null,
        notas: notas || null,
      })
      setGuardando(false)
      if (e.error) return setError(e.error)
      return onSaved(`Compra #${e.numero} corregida${editar.estado === 'recibida' ? '. El stock se recalculó' : ''}.`, null)
    }

    const r = await crearCompra({
      proveedor_id: proveedorId,
      items: resueltas.map(l => ({
        insumo_id: l.insumo_id,
        cantidad: Number(l.cantidad.replace(',', '.')),
        precio: Number(l.precio.replace(',', '.')) || 0,
      })),
      recibida: true,
      fecha: null,
      pagada,
      medio_pago: pagada ? medioPago : null,
      comprobante: comprobante || null,
      notas: notas || null,
    })
    setGuardando(false)
    if (r.error) return setError(r.error)
    onSaved(`Compra #${r.numero} cargada. Quedó en el stock de ${proveedor?.nombre}.`, null)
  }

  return (
    <Modal open titulo={editar ? `Editar compra #${editar.numero}` : 'Nueva compra'} onClose={onClose} ancho="max-w-3xl">
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
          <Campo label="Proveedor">
            <select className="input" value={proveedorId} onChange={e => elegirProveedor(e.target.value)}>
              <option value="">Elegir...</option>
              {form.proveedores.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </Campo>
          {proveedor?.condicion_pago && (
            <p className="text-xs text-[var(--ink-soft)] sm:pt-5">Pago: {proveedor.condicion_pago}</p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <p className="label mb-0">Insumos</p>
            <button onClick={sugerir} className="text-xs link">Sugerir lo que falta</button>
          </div>
          <div className="space-y-2">
            {valores.map((l, idx) => {
              const ins = l.nuevo
                ? { unidad: l.nuevo.unidad, unidad_compra: l.nuevo.unidad_compra, equivalencia: Number(l.nuevo.equivalencia.replace(',', '.')) || 1, stock_actual: 0, stock_minimo: 0 }
                : insumosPorId.get(l.insumo_id)
              return (
                <div key={l.key} className="rounded-lg border border-[var(--paper-line)] p-2.5 space-y-2">
                  <ElegirInsumo
                    insumoId={l.insumo_id}
                    texto={l.texto}
                    nuevo={!!l.nuevo}
                    insumos={catalogo}
                    habituales={habituales}
                    onTexto={texto => cambiarLinea(idx, { texto })}
                    onElegir={ins => cambiarLinea(idx, { insumo_id: ins.id, texto: ins.nombre, nuevo: null })}
                    onCrear={nombre => empezarNuevo(idx, nombre)}
                  />
                  {l.nuevo && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <Campo label="Categoría">
                        <select className="input input-sm" value={l.nuevo.categoria} onChange={e => cambiarLinea(idx, { nuevo: { ...l.nuevo!, categoria: e.target.value } })}>
                          {CATEGORIAS_INSUMO.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </Campo>
                      <Campo label="Se compra en">
                        <select
                          className="input input-sm"
                          value={l.nuevo.unidad_compra}
                          onChange={e => {
                            const unidad_compra = e.target.value
                            const u = unidadesPara(unidad_compra)
                            cambiarLinea(idx, { nuevo: { ...l.nuevo!, unidad_compra, ...u } })
                          }}
                        >
                          {UNIDADES_COMPRA.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </Campo>
                      <Campo label="En el stock">
                        <select className="input input-sm" value={l.nuevo.unidad} onChange={e => cambiarLinea(idx, { nuevo: { ...l.nuevo!, unidad: e.target.value } })}>
                          {UNIDADES_STOCK.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                      </Campo>
                      <Campo label="Trae">
                        <input
                          className="input input-sm"
                          inputMode="decimal"
                          value={l.nuevo.equivalencia}
                          onChange={e => cambiarLinea(idx, { nuevo: { ...l.nuevo!, equivalencia: e.target.value } })}
                        />
                      </Campo>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <input className="input input-sm w-28" inputMode="decimal" placeholder="Cant." value={l.cantidad} onChange={e => cambiarLinea(idx, { cantidad: e.target.value })} />
                    <span className="text-xs text-[var(--ink-soft)] whitespace-nowrap min-w-12">{ins?.unidad_compra || '—'}</span>
                    <span className="text-xs text-[var(--ink-soft)]">$</span>
                    <input className="input input-sm w-32" inputMode="decimal" placeholder="Precio" value={l.precio} onChange={e => cambiarLinea(idx, { precio: e.target.value })} />
                    <button onClick={() => setLineas(prev => prev.length === 1 ? [lineaVacia()] : prev.filter(x => x.key !== l.key))} className="ml-auto text-[var(--ink-soft)] hover:text-[var(--danger)] text-lg" aria-label="Quitar">×</button>
                  </div>
                  {ins && (l.insumo_id || l.nuevo) && (
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-[var(--ink-soft)]">
                      {l.nuevo && <span>1 {l.nuevo.unidad_compra} = {l.nuevo.equivalencia || '—'} {l.nuevo.unidad}</span>}
                      {l.n > 0 && ins.equivalencia !== 1 && <span>= <b className="text-[var(--ink)]">{cantidad(l.n * ins.equivalencia, ins.unidad)}</b> al stock</span>}
                      {l.insumo_id && <span>Hay {cantidad(ins.stock_actual, ins.unidad)}</span>}
                      {l.n > 0 && l.p > 0 && <span>Subtotal {pesos(l.n * l.p)}</span>}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <button onClick={() => setLineas(prev => [...prev, lineaVacia()])} className="btn btn-sm mt-2">+ Agregar insumo</button>
        </div>

        <div className="rounded-lg bg-[var(--paper)] p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={pagada} onChange={e => setPagada(e.target.checked)} /> Ya está pagada
            </label>
            {pagada && (
              <select className="input input-sm w-auto" value={medioPago} onChange={e => setMedioPago(e.target.value)}>
                {Object.entries(MEDIOS_PAGO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            )}
            <input className="input input-sm flex-1 min-w-[150px]" placeholder="N° de factura o remito (opcional)" value={comprobante} onChange={e => setComprobante(e.target.value)} />
          </div>
          <input className="input input-sm" placeholder="Notas (opcional)" value={notas} onChange={e => setNotas(e.target.value)} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-lg font-bold tabular">Costo {pesos(total)}</p>
          </div>
          <div className="flex gap-2 flex-wrap justify-end">
            <button onClick={onClose} className="btn">Cancelar</button>
            <button onClick={() => guardar()} disabled={guardando} className="btn btn-primary">
              {guardando ? 'Guardando...' : 'Guardar compra'}
            </button>
          </div>
        </div>
        <MensajeError error={error} />
      </div>
    </Modal>
  )
}

function ElegirInsumo({
  insumoId,
  texto,
  nuevo,
  insumos,
  habituales,
  onTexto,
  onElegir,
  onCrear,
}: {
  insumoId: string
  texto: string
  nuevo: boolean
  insumos: DatosFormCompra['insumos']
  habituales: DatosFormCompra['insumos']
  onTexto: (texto: string) => void
  onElegir: (ins: DatosFormCompra['insumos'][number]) => void
  onCrear: (nombre: string) => void
}) {
  const [q, setQ] = useState('')
  const habitualesIds = new Set(habituales.map(i => i.id))
  const filtro = q.trim().toLowerCase()
  const visibles = insumos
    .filter(i => i.id === insumoId || !filtro || i.nombre.toLowerCase().includes(filtro))
    .sort((a, b) => Number(habitualesIds.has(b.id)) - Number(habitualesIds.has(a.id)) || a.nombre.localeCompare(b.nombre, 'es'))

  if (nuevo) {
    return (
      <div>
        <input className="input input-sm" value={texto} onChange={e => onTexto(e.target.value)} placeholder="Nombre del insumo" />
        <p className="text-[11px] text-[var(--gold)] mt-1">Se da de alta con esta compra</p>
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      <select
        className="input input-sm"
        value={insumoId}
        onChange={e => {
          const ins = insumos.find(i => i.id === e.target.value)
          if (ins) onElegir(ins)
        }}
      >
        <option value="">Elegir insumo...</option>
        {visibles.map(i => (
          <option key={i.id} value={i.id}>{i.nombre} · {i.unidad_compra}</option>
        ))}
      </select>
      <input
        className="input input-sm"
        placeholder="Buscar por nombre"
        value={q}
        onChange={e => setQ(e.target.value)}
      />
      {filtro && !insumos.some(i => i.nombre.toLowerCase().includes(filtro)) && (
        <button type="button" onClick={() => onCrear(q.trim())} className="text-xs link text-left">
          No está en el stock. Cargar «{q.trim()}»
        </button>
      )}
    </div>
  )
}
