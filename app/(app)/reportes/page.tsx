import Link from 'next/link'
import { CANALES, labelCategoria } from '@/lib/catalogo'
import { cantidad, hoyAR, num, pesos } from '@/lib/formato'
import { planDeCompras } from '@/lib/compras-sugeridas'
import { getDatosFormCompra } from '@/lib/datos/compras'
import { lunesDe, reporteSemana, sumarDias, type Totales } from '@/lib/datos/reporte'
import KpiCard from '@/components/KpiCard'
import CopiarTexto from '@/components/CopiarTexto'

export const dynamic = 'force-dynamic'

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

function fechaCorta(f: string) {
  const [, m, d] = f.split('-')
  return `${Number(d)}/${Number(m)}`
}

/** Variación porcentual contra la semana anterior; null si no hay base para comparar. */
function variacion(actual: number, anterior: number) {
  if (!anterior) return null
  return ((actual - anterior) / anterior) * 100
}

function tendencia(actual: number, anterior: number, masEsMejor = true) {
  const v = variacion(actual, anterior)
  if (v == null || Math.abs(v) < 0.5) return null
  return { label: `${v > 0 ? '+' : '−'}${num(Math.abs(v), 0)}% vs semana anterior`, positive: masEsMejor ? v > 0 : v < 0 }
}

function margen(t: Totales) {
  return t.ingresos > 0 ? ((t.ingresos - t.cmv) / t.ingresos) * 100 : null
}

export default async function ReportesPage({ searchParams }: { searchParams: Promise<{ semana?: string }> }) {
  const sp = await searchParams
  const hoy = hoyAR()
  const lunesActual = lunesDe(hoy)
  const pedido = sp.semana && /^\d{4}-\d{2}-\d{2}$/.test(sp.semana) ? lunesDe(sp.semana) : null
  // Por defecto la última semana cerrada; si es lunes temprano igual se ve algo útil
  const lunes = pedido && pedido <= lunesActual ? pedido : sumarDias(lunesActual, -7)
  const domingo = sumarDias(lunes, 6)
  const enCurso = lunes === lunesActual

  const [r, form] = await Promise.all([reporteSemana(lunes), getDatosFormCompra()])
  const { actual: a, anterior: b } = r
  const plan = planDeCompras(form)
  const aReponer = plan.reduce((n, g) => n + g.items.length, 0)
  const costoReponer = plan.reduce((n, g) => n + g.total, 0)

  const ticket = a.ventas ? a.ingresos / a.ventas : 0
  const ticketAnt = b.ventas ? b.ingresos / b.ventas : 0
  const mg = margen(a)
  const mgAnt = margen(b)

  const porDia = new Map(r.dias.map(d => [d.dia, d]))
  const dias = DIAS.map((nombre, i) => {
    const f = sumarDias(lunes, i)
    return { nombre, fecha: f, ventas: porDia.get(f)?.ventas ?? 0, ingresos: porDia.get(f)?.ingresos ?? 0 }
  })
  const maxDia = Math.max(1, ...dias.map(d => d.ingresos))
  const mejorDia = dias.reduce((m, d) => (d.ingresos > m.ingresos ? d : m), dias[0])
  const horaPico = r.horas.reduce<{ hora: number; ventas: number } | null>((m, h) => (!m || h.ventas > m.ventas ? h : m), null)

  const top = r.productos.slice(0, 8)
  const conMargen = r.productos
    .filter(p => p.ingresos > 0 && p.unidades >= 3)
    .map(p => ({ ...p, margen: ((p.ingresos - p.costo) / p.ingresos) * 100 }))
  const peorMargen = [...conMargen].sort((x, y) => x.margen - y.margen).slice(0, 4)
  const mermaTotal = r.mermas.reduce((n, m) => n + m.costo, 0)

  const texto = [
    `Resumen semanal La Sazón · ${fechaCorta(lunes)} al ${fechaCorta(domingo)}${enCurso ? ' (en curso)' : ''}`,
    `Ventas: ${a.ventas} pedidos · ${pesos(a.ingresos)}${variacion(a.ingresos, b.ingresos) != null ? ` (${num(variacion(a.ingresos, b.ingresos)!, 0)}% vs semana anterior)` : ''}`,
    `Ticket promedio: ${pesos(ticket)}`,
    mg != null ? `Margen bruto: ${num(mg, 0)}% (costo de lo vendido ${pesos(a.cmv)})` : null,
    a.descuentos ? `Descuentos y regalos: ${pesos(a.descuentos)}` : null,
    a.ventas ? `Mejor día: ${mejorDia.nombre} ${fechaCorta(mejorDia.fecha)} (${pesos(mejorDia.ingresos)})` : null,
    top.length ? `Más vendidos: ${top.slice(0, 3).map(p => `${p.nombre} (${p.unidades})`).join(', ')}` : null,
    `Compras recibidas: ${pesos(a.compras)}`,
    mermaTotal ? `Mermas: ${pesos(mermaTotal)}` : null,
    aReponer ? `Para reponer: ${aReponer} insumos, aprox. ${pesos(costoReponer)}` : 'Stock: nada urgente para reponer',
  ].filter(Boolean).join('\n')

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Reporte semanal</h1>
          <p className="sub mt-1">
            Lunes {fechaCorta(lunes)} al domingo {fechaCorta(domingo)}
            {enCurso ? ' · semana en curso' : ''} · comparado con la semana anterior
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/reportes?semana=${sumarDias(lunes, -7)}`} className="btn btn-sm">← Anterior</Link>
          {lunes < lunesActual && (
            <Link href={`/reportes?semana=${sumarDias(lunes, 7)}`} className="btn btn-sm">Siguiente →</Link>
          )}
          <CopiarTexto texto={texto} label="Copiar para WhatsApp" />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Vendido" value={pesos(a.ingresos)} hint={`${a.ventas} pedidos`} trend={tendencia(a.ingresos, b.ingresos)} accent="gold" />
        <KpiCard label="Ticket promedio" value={pesos(ticket)} trend={tendencia(ticket, ticketAnt)} accent="ink" />
        <KpiCard
          label="Margen bruto"
          value={mg != null ? `${num(mg, 0)}%` : '—'}
          hint={`costo de lo vendido ${pesos(a.cmv)}`}
          trend={mg != null && mgAnt != null && Math.abs(mg - mgAnt) >= 0.5
            ? { label: `${mg > mgAnt ? '+' : '−'}${num(Math.abs(mg - mgAnt), 1)} puntos`, positive: mg > mgAnt }
            : null}
          accent="ok"
        />
        <KpiCard
          label="Clientes"
          value={String(a.clientes)}
          hint={`${a.clientes_nuevos} nuevos · ${a.canceladas} ${a.canceladas === 1 ? 'cancelada' : 'canceladas'}`}
          trend={tendencia(a.clientes, b.clientes)}
          accent="ember"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="card lg:col-span-2">
          <div className="card-head">
            <h2 className="h2">Día por día</h2>
            {horaPico && <span className="text-xs text-[var(--ink-soft)]">Hora pico: {horaPico.hora}:00 a {horaPico.hora + 1}:00</span>}
          </div>
          <ul className="px-5 py-4 space-y-2">
            {dias.map(d => (
              <li key={d.fecha} className="flex items-center gap-3 text-sm">
                <span className="w-24 shrink-0">{d.nombre} <span className="text-[var(--ink-soft)] text-xs">{fechaCorta(d.fecha)}</span></span>
                <div className="flex-1 h-2.5 rounded-full bg-[var(--line-soft)] overflow-hidden">
                  <div className="h-full rounded-full bg-[var(--gold)]" style={{ width: `${(d.ingresos / maxDia) * 100}%` }} />
                </div>
                <span className="w-10 text-right tabular text-[var(--ink-soft)]">{d.ventas}</span>
                <span className="w-24 text-right tabular">{pesos(d.ingresos)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="card">
          <div className="card-head"><h2 className="h2">Plata que entra y sale</h2></div>
          <ul className="px-5 py-4 space-y-2 text-sm">
            <Fila label="Vendido" valor={pesos(a.ingresos)} />
            <Fila label="Costo de lo vendido" valor={`−${pesos(a.cmv)}`} />
            <Fila label="Descuentos y regalos" valor={pesos(a.descuentos)} suave />
            <Fila label="Compras recibidas" valor={pesos(a.compras)} detalle={b.compras ? `semana anterior ${pesos(b.compras)}` : undefined} />
            <Fila label="Mermas" valor={pesos(mermaTotal)} detalle={mermaTotal ? undefined : 'sin mermas cargadas'} />
            <li className="pt-2 border-t border-[var(--paper-line)] flex justify-between font-semibold">
              <span>Margen bruto</span><span className="tabular">{pesos(a.ingresos - a.cmv)}</span>
            </li>
          </ul>
          <p className="px-5 pb-4 text-[11px] text-[var(--ink-soft)]">
            El margen bruto es venta menos costo de los insumos según la receta. No incluye sueldos, alquiler ni servicios.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className="card">
          <div className="card-head"><h2 className="h2">Más vendidos</h2></div>
          {top.length === 0 ? <p className="px-5 py-4 sub">Sin ventas esta semana.</p> : (
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--ink-soft)]">
                  <th className="px-5 py-2">Producto</th>
                  <th className="px-3 py-2 text-right">Unid.</th>
                  <th className="px-3 py-2 text-right">Vendido</th>
                  <th className="px-5 py-2 text-right">Margen</th>
                </tr>
              </thead>
              <tbody>
                {top.map(p => (
                  <tr key={p.id} className="border-t border-[var(--paper-line)]">
                    <td className="px-5 py-2">{p.nombre} <span className="text-[11px] text-[var(--ink-soft)]">{labelCategoria(p.categoria)}</span></td>
                    <td className="px-3 py-2 text-right tabular">{p.unidades}</td>
                    <td className="px-3 py-2 text-right tabular">{pesos(p.ingresos)}</td>
                    <td className="px-5 py-2 text-right tabular">{p.ingresos ? `${num(((p.ingresos - p.costo) / p.ingresos) * 100, 0)}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>

        <div className="space-y-5">
          {peorMargen.length > 0 && (
            <div className="card">
              <div className="card-head">
                <h2 className="h2">Menos margen</h2>
                <span className="text-xs text-[var(--ink-soft)]">revisá precio o receta</span>
              </div>
              <ul className="px-5 py-3 space-y-1.5 text-sm">
                {peorMargen.map(p => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <Link href={`/menu/${p.id}`} className="hover:underline">{p.nombre}</Link>
                    <span className={`tabular ${p.margen < 50 ? 'text-[var(--danger)]' : ''}`}>{num(p.margen, 0)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="card">
            <div className="card-head"><h2 className="h2">Por canal</h2></div>
            <ul className="px-5 py-3 space-y-1.5 text-sm">
              {r.canales.length === 0 && <li className="text-[var(--ink-soft)]">Sin ventas.</li>}
              {r.canales.map(c => (
                <li key={c.clave} className="flex justify-between gap-3">
                  <span>{CANALES[c.clave] ?? c.clave} <span className="text-[var(--ink-soft)]">· {c.ventas}</span></span>
                  <span className="tabular">{pesos(c.ingresos)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card">
            <div className="card-head">
              <h2 className="h2">Stock</h2>
              <Link href="/compras" className="text-xs link">Ver qué comprar</Link>
            </div>
            <div className="px-5 py-3 text-sm space-y-2">
              <p>
                {aReponer
                  ? <>Hay <b>{aReponer}</b> {aReponer === 1 ? 'insumo' : 'insumos'} para reponer, aprox. <b className="tabular">{pesos(costoReponer)}</b> para cubrir una semana.</>
                  : 'Nada urgente para reponer.'}
              </p>
              {r.mermas.length > 0 && (
                <ul className="text-xs text-[var(--ink-soft)] space-y-0.5">
                  {r.mermas.map(m => (
                    <li key={m.nombre} className="flex justify-between gap-3">
                      <span>Merma {m.nombre} · {cantidad(m.cantidad, m.unidad)}</span>
                      <span className="tabular">{pesos(m.costo)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Fila({ label, valor, detalle, suave }: { label: string; valor: string; detalle?: string; suave?: boolean }) {
  return (
    <li className="flex justify-between gap-3">
      <span className={suave ? 'text-[var(--ink-soft)]' : ''}>
        {label}
        {detalle && <span className="block text-[11px] text-[var(--ink-soft)]">{detalle}</span>}
      </span>
      <span className="tabular">{valor}</span>
    </li>
  )
}
