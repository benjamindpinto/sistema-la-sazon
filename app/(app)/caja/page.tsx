import Link from 'next/link'
import { MEDIOS_PAGO } from '@/lib/catalogo'
import { fechaHora, hora, pesos } from '@/lib/formato'
import { cajaAbierta, cajasCerradas, getCaja, movimientosCaja, resumenCaja, type Caja, type MovimientoCaja, type ResumenCaja } from '@/lib/datos/caja'
import { abrirCaja, borrarMovimientoCaja, cerrarCaja, movimientoCaja, reabrirCaja } from '@/app/actions/caja'
import { verifySession } from '@/lib/dal'
import { MensajeError } from '@/components/ui'

export const dynamic = 'force-dynamic'

export default async function CajaPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string; error?: string; ok?: string }>
}) {
  const sp = await searchParams
  const [abierta, historial] = await Promise.all([cajaAbierta(), cajasCerradas()])
  const vista = sp.ver ? await getCaja(sp.ver) : null

  if (vista && vista.cerrada_en) {
    const [movs, { rol }] = await Promise.all([movimientosCaja(vista.id), verifySession()])
    const esUltima = !abierta && historial[0]?.id === vista.id
    return (
      <div className="space-y-6">
        <div>
          <Link href="/caja" className="text-xs link">← Caja</Link>
          <h1 className="h1 mt-1">Cierre de caja #{vista.numero}</h1>
          <p className="sub mt-1">
            {fechaHora(vista.abierta_en)} a {fechaHora(vista.cerrada_en)}
            {vista.cerrada_por_nombre ? ` · cerró ${vista.cerrada_por_nombre}` : ''}
          </p>
        </div>
        <Arqueo caja={vista} />
        <Resumen r={vista.resumen!} fondo={vista.fondo_inicial} />
        <Movimientos movs={movs} editable={false} />
        {vista.notas && <div className="card px-5 py-4 text-sm"><b>Notas:</b> {vista.notas}</div>}
        <MensajeError error={sp.error} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BotonImprimir />
          {rol === 'dueno' && esUltima && (
            <form action={reabrirCaja}>
              <input type="hidden" name="caja_id" value={vista.id} />
              <button type="submit" className="btn btn-sm">Reabrir caja</button>
            </form>
          )}
        </div>
      </div>
    )
  }

  const [res, movs] = abierta ? await Promise.all([resumenCaja(abierta.id), movimientosCaja(abierta.id)]) : [null, []]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Caja</h1>
        <p className="sub mt-1">
          {abierta
            ? `Abierta ${fechaHora(abierta.abierta_en)}${abierta.abierta_por_nombre ? ` por ${abierta.abierta_por_nombre}` : ''} · fondo ${pesos(abierta.fondo_inicial)}`
            : 'Abrí la caja al empezar el turno con el efectivo que hay para dar cambio.'}
        </p>
      </div>

      <MensajeError error={sp.error} />

      {!abierta && (
        <form action={abrirCaja} className="card px-5 py-5 flex flex-wrap items-end gap-3 max-w-xl">
          <label className="flex-1 min-w-[180px]">
            <span className="label">Fondo inicial (efectivo para cambio)</span>
            <input name="fondo" inputMode="decimal" placeholder="Ej. 20.000" className="input" autoFocus />
          </label>
          <button type="submit" className="btn btn-ember">Abrir caja</button>
        </form>
      )}

      {abierta && res && (
        <>
          <Resumen r={res} fondo={abierta.fondo_inicial} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            <div className="space-y-3">
              <Movimientos movs={movs} editable />
              <form action={movimientoCaja} className="card px-5 py-4 space-y-3">
                <p className="eyebrow">Ingreso o egreso de efectivo</p>
                <p className="text-xs text-[var(--ink-soft)]">
                  Pagos a proveedores con plata de la caja, retiros, cambio que trajiste. Las ventas se suman solas.
                </p>
                <div className="flex flex-wrap gap-2">
                  <select name="tipo" defaultValue="egreso" className="input input-sm w-auto">
                    <option value="egreso">Sale (egreso)</option>
                    <option value="ingreso">Entra (ingreso)</option>
                  </select>
                  <input name="monto" inputMode="decimal" placeholder="Monto" className="input input-sm w-32" />
                  <input name="motivo" placeholder="Motivo" className="input input-sm flex-1 min-w-[160px]" maxLength={200} />
                  <button type="submit" className="btn btn-sm">Cargar</button>
                </div>
              </form>
            </div>

            <form action={cerrarCaja} className="card px-5 py-5 space-y-3">
              <input type="hidden" name="caja_id" value={abierta.id} />
              <p className="eyebrow">Cerrar caja</p>
              <p className="text-sm">
                Tendría que haber <b className="tabular">{pesos(res.efectivo_esperado)}</b> en efectivo.
              </p>
              {res.pendientes > 0 && (
                <p className="text-xs text-[var(--warn)]">
                  Hay {res.pendientes} {res.pendientes === 1 ? 'pedido pendiente' : 'pedidos pendientes'} sin confirmar: no se cuentan.{' '}
                  <Link href="/ventas?vista=cola" className="link">Ver cola</Link>
                </p>
              )}
              <label className="block">
                <span className="label">Efectivo contado</span>
                <input name="contado" inputMode="decimal" placeholder="Lo que hay en la caja" className="input" required />
              </label>
              <label className="block">
                <span className="label">Notas (opcional)</span>
                <input name="notas" placeholder="Ej. faltan $500 de un vuelto" className="input" maxLength={500} />
              </label>
              <button type="submit" className="btn btn-ember w-full py-3">Cerrar caja</button>
              <p className="text-[11px] text-[var(--ink-soft)]">Al cerrar se guarda la foto de los totales y la diferencia del arqueo.</p>
            </form>
          </div>
        </>
      )}

      <div className="card">
        <div className="card-head"><h2 className="h2">Cierres anteriores</h2></div>
        {historial.length === 0 ? (
          <p className="px-5 py-4 text-sm text-[var(--ink-soft)]">Todavía no hay cierres.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--ink-soft)]">
                <th className="px-5 py-2">Caja</th>
                <th className="px-3 py-2">Cierre</th>
                <th className="px-3 py-2 text-right">Ventas</th>
                <th className="px-3 py-2 text-right">Esperado</th>
                <th className="px-3 py-2 text-right">Contado</th>
                <th className="px-5 py-2 text-right">Diferencia</th>
              </tr>
            </thead>
            <tbody>
              {historial.map(c => (
                <tr key={c.id} className="border-t border-[var(--paper-line)]">
                  <td className="px-5 py-2"><Link href={`/caja?ver=${c.id}`} className="link">#{c.numero}</Link></td>
                  <td className="px-3 py-2">{fechaHora(c.cerrada_en)}</td>
                  <td className="px-3 py-2 text-right tabular">{pesos(c.resumen?.total ?? 0)}</td>
                  <td className="px-3 py-2 text-right tabular">{pesos(c.efectivo_esperado)}</td>
                  <td className="px-3 py-2 text-right tabular">{pesos(c.efectivo_contado)}</td>
                  <td className={`px-5 py-2 text-right tabular font-semibold ${colorDif(c.diferencia)}`}>{signo(c.diferencia)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function colorDif(d: number | null) {
  if (d == null || Math.abs(d) < 1) return 'text-[var(--ok)]'
  return d < 0 ? 'text-[var(--danger)]' : 'text-[var(--warn)]'
}

function signo(d: number | null) {
  if (d == null) return '—'
  if (Math.abs(d) < 1) return 'Cuadra'
  return `${d > 0 ? '+' : '−'}${pesos(Math.abs(d))}`
}

function Arqueo({ caja }: { caja: Caja }) {
  const d = caja.diferencia
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <Dato label="Efectivo esperado" valor={pesos(caja.efectivo_esperado)} />
      <Dato label="Efectivo contado" valor={pesos(caja.efectivo_contado)} />
      <Dato
        label="Diferencia"
        valor={signo(d)}
        detalle={d == null || Math.abs(d) < 1 ? 'La caja cuadra' : d < 0 ? 'Falta plata' : 'Sobra plata'}
        clase={colorDif(d)}
      />
    </div>
  )
}

function Resumen({ r, fondo }: { r: ResumenCaja; fondo: number }) {
  const medios = Object.entries(r.por_medio).sort((a, b) => b[1].total - a[1].total)
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
      <div className="grid grid-cols-2 gap-3">
        <Dato label="Ventas" valor={String(r.ventas)} detalle={r.canceladas ? `${r.canceladas} canceladas` : undefined} />
        <Dato label="Total vendido" valor={pesos(r.total)} />
        <Dato label="Efectivo esperado" valor={pesos(r.efectivo_esperado)} detalle="fondo + ventas en efectivo + ingresos − egresos" />
        <Dato label="Ticket promedio" valor={pesos(r.ventas ? r.total / r.ventas : 0)} />
      </div>
      <div className="card">
        <div className="card-head"><h2 className="h2">Por medio de pago</h2></div>
        <ul className="px-5 py-3 space-y-1.5 text-sm">
          {medios.length === 0 && <li className="text-[var(--ink-soft)]">Sin ventas todavía.</li>}
          {medios.map(([medio, v]) => (
            <li key={medio} className="flex justify-between gap-3">
              <span>{MEDIOS_PAGO[medio] ?? medio} <span className="text-[var(--ink-soft)]">· {v.ventas}</span></span>
              <span className="tabular">{pesos(v.total)}</span>
            </li>
          ))}
          <li className="flex justify-between gap-3 border-t border-[var(--paper-line)] pt-2 mt-2 text-[var(--ink-soft)]">
            <span>Efectivo: fondo {pesos(fondo)} + ingresos {pesos(r.ingresos)} − egresos {pesos(r.egresos)}</span>
          </li>
        </ul>
      </div>
    </div>
  )
}

function Movimientos({ movs, editable }: { movs: MovimientoCaja[]; editable: boolean }) {
  return (
    <div className="card">
      <div className="card-head"><h2 className="h2">Ingresos y egresos</h2></div>
      {movs.length === 0 ? (
        <p className="px-5 py-4 text-sm text-[var(--ink-soft)]">Sin movimientos de efectivo cargados.</p>
      ) : (
        <ul className="divide-y divide-[var(--paper-line)]">
          {movs.map(m => (
            <li key={m.id} className="px-5 py-2.5 flex items-center gap-3 text-sm">
              <span className="text-[var(--ink-soft)] tabular w-12">{hora(m.creado_en)}</span>
              <span className="flex-1 min-w-0 truncate">{m.motivo}</span>
              <span className={`tabular font-semibold ${m.tipo === 'egreso' ? 'text-[var(--danger)]' : 'text-[var(--ok)]'}`}>
                {m.tipo === 'egreso' ? '−' : '+'}{pesos(m.monto)}
              </span>
              {editable && (
                <form action={borrarMovimientoCaja}>
                  <input type="hidden" name="id" value={m.id} />
                  <button type="submit" className="text-[11px] text-[var(--ink-soft)] hover:text-[var(--danger)]" aria-label="Borrar movimiento">×</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Dato({ label, valor, detalle, clase = '' }: { label: string; valor: string; detalle?: string; clase?: string }) {
  return (
    <div className="card px-4 py-3.5">
      <p className="eyebrow">{label}</p>
      <p className={`text-2xl font-bold tabular mt-1 ${clase}`}>{valor}</p>
      {detalle && <p className="text-[11px] text-[var(--ink-soft)] mt-0.5">{detalle}</p>}
    </div>
  )
}

function BotonImprimir() {
  return (
    <p className="text-xs text-[var(--ink-soft)]">
      Para imprimir o guardar en PDF usá Ctrl/Cmd + P.
    </p>
  )
}
