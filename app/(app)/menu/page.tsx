import Link from 'next/link'
import TablaMenu from '@/components/TablaMenu'
import TablaAgregados from '@/components/TablaAgregados'
import CartaQrAdmin from '@/components/CartaQrAdmin'
import { MensajeError } from '@/components/ui'
import { itemsPromos, listarAgregados, listarProductosMenu } from '@/lib/datos/menu'
import { origenPublico, urlsMesas } from '@/lib/mesa'
import { getConfigLocal, whatsappLocal } from '@/lib/datos/config-local'

export const dynamic = 'force-dynamic'

const SECCIONES = [
  { id: 'productos', label: 'Productos' },
  { id: 'agregados', label: 'Agregados' },
  { id: 'carta', label: 'Carta (QR)' },
] as const

type Seccion = (typeof SECCIONES)[number]['id']

export default async function MenuPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string; nuevo?: string; editar?: string; aviso?: string; error?: string }>
}) {
  const sp = await searchParams
  const cfgLocal = await getConfigLocal()
  const { vista } = sp
  const seccion: Seccion = SECCIONES.some(s => s.id === vista) ? (vista as Seccion) : 'productos'

  const productos = await listarProductosMenu()
  /** Bebidas, acompañamientos, promos y postres no llevan receta de cocina. */
  const sinRecetaCats = new Set(['bebida', 'acompanamiento', 'postre', 'promo'])
  const sinReceta = productos.filter(
    p => p.activo && p.insumos_en_receta === 0 && !sinRecetaCats.has(p.categoria),
  )
  const agregados = await listarAgregados(undefined, true)
  const promos = await itemsPromos()
  const contenidoPromo = Object.fromEntries(Object.entries(promos).map(([id, items]) => [id, items.length]))

  const sub =
    seccion === 'agregados'
      ? 'Extras y toppings que se suman o sacan al armar en caja.'
        : seccion === 'carta'
        ? 'Link y QR para la carta (promos, burgers, pizzas, bebidas). Historial de mesa en Ventas → Mesas.'
        : 'Precios, costo de cada producto según su receta y margen por tamaño.'

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Menú y recetas</h1>
        <p className="sub mt-1">{sub}</p>
      </div>

      <div className="flex gap-1.5 bg-[var(--char)] border border-[var(--line-soft)] rounded-xl p-1 w-fit max-w-full overflow-x-auto">
        {SECCIONES.map(s => (
          <Link
            key={s.id}
            href={s.id === 'productos' ? '/menu' : `/menu?vista=${s.id}`}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              seccion === s.id
                ? 'bg-[var(--gold)] text-[var(--void)]'
                : 'text-[var(--ink-soft)] hover:bg-white/[0.04] hover:text-[var(--ink)]'
            }`}
          >
            {s.label}
          </Link>
        ))}
      </div>

      {sp.aviso === 'producto' && (
        <div className="card px-4 py-2.5 text-sm bg-[var(--ok-bg)] border-[var(--ok)]/30 text-[var(--ok)]">Producto guardado.</div>
      )}
      {sp.aviso === 'eliminado' && (
        <div className="card px-4 py-2.5 text-sm bg-[var(--ok-bg)] border-[var(--ok)]/30 text-[var(--ok)]">Producto eliminado.</div>
      )}
      {sp.aviso === 'agregado' && (
        <div className="card px-4 py-2.5 text-sm bg-[var(--ok-bg)] border-[var(--ok)]/30 text-[var(--ok)]">Agregado guardado.</div>
      )}
      {sp.error && seccion !== 'productos' && seccion !== 'agregados' && <MensajeError error={sp.error} />}

      {seccion === 'productos' && (
        <>
          {sinReceta.length > 0 && (
            <div className="card px-5 py-3 bg-[var(--warn-bg)] border-[var(--warn)]/30 text-sm">
              <b className="text-[var(--warn)]">{sinReceta.length} {sinReceta.length === 1 ? 'producto no tiene' : 'productos no tienen'} receta:</b>{' '}
              {sinReceta.map(p => p.nombre).join(', ')}. Sus ventas no descuentan stock hasta que la cargues.
            </div>
          )}
          <TablaMenu
            productos={productos}
            contenidoPromo={contenidoPromo}
            editando={sp.editar ? productos.find(p => p.id === sp.editar) ?? null : null}
            nuevo={sp.nuevo === '1'}
            error={sp.error}
          />
        </>
      )}

      {seccion === 'agregados' && (
        <TablaAgregados
          items={agregados}
          editando={sp.editar ? agregados.find(a => a.id === sp.editar) ?? null : null}
          nuevo={sp.nuevo === '1'}
          error={sp.error}
        />
      )}

      {seccion === 'carta' && <CartaQrAdmin origin={await origenPublico()} mesasQr={urlsMesas(cfgLocal.mesas)} whatsappConfigurado={Boolean(whatsappLocal(cfgLocal))} />}
    </div>
  )
}
