import Link from 'next/link'
import { cantidad, num, pesos } from '@/lib/formato'
import { planDeCompras } from '@/lib/compras-sugeridas'
import KpiCard from '@/components/KpiCard'
import Compras from '@/components/Compras'
import { filtrarCompras, getComprasKpis, getDatosFormCompra } from '@/lib/datos/compras'

export const dynamic = 'force-dynamic'

export default async function ComprasPage({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string; nueva?: string; proveedor?: string; ver?: string; sugerir?: string }>
}) {
  const sp = await searchParams
  const filtro = ['no_pagado', 'sin_pagar'].includes(sp.filtro ?? '') ? sp.filtro! : 'todas'
  const [compras, kpis, form] = await Promise.all([
    filtrarCompras(filtro),
    getComprasKpis(),
    getDatosFormCompra(),
  ])
  const plan = planDeCompras(form)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Compras</h1>
        <p className="sub mt-1">Lo que compraste, a qué proveedor y cuánto salió. Al guardarla entra al stock.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <KpiCard label="Gastado este mes" value={pesos(kpis.gastado_mes)} hint="compras cargadas" accent="ink" />
        <KpiCard label="No pagado" value={String(kpis.no_pagado)} hint={kpis.no_pagado ? pesos(kpis.deuda) : 'Todo pagado'} accent={kpis.no_pagado ? 'danger' : 'ok'} />
        <KpiCard label="Deuda con proveedores" value={pesos(kpis.deuda)} hint={kpis.proveedores_deuda ? `${kpis.proveedores_deuda} proveedores` : 'Todo pagado'} accent={kpis.deuda ? 'danger' : 'ok'} />
      </div>

      {plan.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h2 className="h2">Qué comprar</h2>
            <span className="text-xs text-[var(--ink-soft)]">según el consumo de los últimos 30 días, para cubrir una semana</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 px-5 py-4">
            {plan.map(g => (
              <div key={g.proveedor?.id ?? 'sin'} className="rounded-lg border border-[var(--paper-line)] p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{g.proveedor?.nombre ?? 'Sin proveedor con precio'}</p>
                    {g.proveedor?.dias_entrega && <p className="text-[11px] text-[var(--ink-soft)]">Entrega: {g.proveedor.dias_entrega}</p>}
                  </div>
                  <span className="text-sm tabular">≈ {pesos(g.total)}</span>
                </div>
                <ul className="text-xs space-y-1">
                  {g.items.map(it => (
                    <li key={it.insumo.id} className="flex justify-between gap-2">
                      <span>
                        {it.insumo.nombre}{' '}
                        <span className={it.dias != null && it.dias < 2 ? 'text-[var(--danger)]' : 'text-[var(--ink-soft)]'}>
                          · {it.dias == null ? 'sin consumo' : it.dias < 1 ? 'no llega a mañana' : `alcanza ${Math.floor(it.dias)} ${Math.floor(it.dias) === 1 ? 'día' : 'días'}`}
                        </span>
                      </span>
                      <span className="tabular shrink-0">{num(it.cantidad, 1)} {it.insumo.unidad_compra}</span>
                    </li>
                  ))}
                </ul>
                {g.proveedor?.pedido_minimo && g.total < g.proveedor.pedido_minimo ? (
                  <p className="text-[11px] text-[var(--warn)]">No llega al pedido mínimo ({pesos(g.proveedor.pedido_minimo)}).</p>
                ) : null}
                {g.proveedor ? (
                  <Link href={`/compras?nueva=1&proveedor=${g.proveedor.id}&sugerir=1`} className="btn btn-sm btn-ember">Armar pedido</Link>
                ) : (
                  <p className="text-[11px] text-[var(--ink-soft)]">Cargá el precio de algún proveedor para estos insumos. Stock actual: {g.items.map(it => cantidad(it.insumo.stock_actual, it.insumo.unidad)).join(', ')}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <Compras
        compras={compras}
        filtro={filtro}
        abrirNueva={sp.nueva === '1'}
        proveedorInicial={sp.proveedor ?? null}
        sugerir={sp.sugerir === '1'}
        verId={sp.ver ?? null}
        form={form}
      />
    </div>
  )
}
