import Image from 'next/image'
import type { Metadata } from 'next'
import { ORDEN_CATEGORIAS } from '@/lib/catalogo'
import { itemsPromos, listarAgregados, listarProductosMenu } from '@/lib/datos/menu'
import { recetasCaja } from '@/lib/datos/recetas'
import { historialMesaCarta } from '@/lib/datos/ventas'
import { mesaValida } from '@/lib/mesa'
import { getConfigLocal, whatsappLocal } from '@/lib/datos/config-local'
import { estadoCarta, textoHorarios } from '@/lib/horario'
import CartaPedido from '@/components/CartaPedido'
import CartaHistorialMesa from '@/components/CartaHistorialMesa'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'La Sazón · Carta',
  description: 'Carta digital de La Sazón — pedí desde la mesa o por WhatsApp.',
  robots: { index: false, follow: false },
}

export default async function CartaPage({
  searchParams,
}: {
  searchParams: Promise<{ mesa?: string; t?: string }>
}) {
  const { mesa: mesaRaw, t } = await searchParams
  const cfg = await getConfigLocal()
  const estado = estadoCarta(cfg)
  // La mesa sólo vale con el código del QR; si alguien escribe ?mesa=5 a mano, entra a la carta general.
  const mesa = mesaValida(mesaRaw, t, cfg.mesas)
  const qrInvalido = mesaRaw != null && mesa == null
  const tokenQr = mesa != null ? String(t) : null
  const whatsappConfigurado = Boolean(whatsappLocal(cfg))
  const palabras = cfg.nombre.trim().split(/\s+/)
  const nombreInicio = palabras.length > 1 ? palabras.slice(0, -1).join(' ') + ' ' : ''
  const nombreFin = palabras[palabras.length - 1]

  const [todos, recetasInternas, agregadosHamburguesa, agregadosPizzita, ventasHoy, promos] = await Promise.all([
    listarProductosMenu(),
    recetasCaja(),
    listarAgregados('hamburguesa', false),
    listarAgregados('pizzita', false),
    mesa != null ? historialMesaCarta(mesa) : Promise.resolve([]),
    itemsPromos(),
  ])
  // A la carta pública sólo van datos de venta: nada de costos, ventas ni cantidades de receta.
  const productos = todos.filter(p => p.activo).map(p => ({
    ...p,
    costo_simple: 0,
    costo_doble: 0,
    costo_triple: 0,
    insumos_en_receta: 0,
    vendidas_30d: 0,
  }))
  const recetas = Object.fromEntries(
    Object.entries(recetasInternas).map(([id, lineas]) => [
      id,
      lineas.map(l => ({
        ...l,
        cant_simple: l.cant_simple > 0 ? 1 : 0,
        cant_doble: l.cant_doble > 0 ? 1 : 0,
        cant_triple: l.cant_triple > 0 ? 1 : 0,
      })),
    ]),
  )
  const categorias = ORDEN_CATEGORIAS.filter(c => productos.some(p => p.categoria === c))
  // Pedidos de la mesa en el día (del más viejo al más nuevo), sin los cancelados.
  const historialMesa = ventasHoy

  return (
    <div className="min-h-screen relative">
      <div
        className="pointer-events-none fixed inset-0 opacity-90"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 70% 50% at 50% -10%, rgba(31,107,58,0.18), transparent 55%), radial-gradient(ellipse 50% 40% at 100% 80%, rgba(252,228,180,0.06), transparent 45%)',
        }}
      />

      <header className="relative pt-10 pb-6 px-5 text-center anim-fade-up">
        <Image
          src="/logo-la-sazon.png"
          alt={cfg.nombre}
          width={112}
          height={112}
          priority
          className="mx-auto rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
        />
        <h1 className="font-display text-[clamp(2.4rem,8vw,3.4rem)] font-extrabold tracking-tight mt-5 leading-none">
          {nombreInicio}<span className="text-[var(--gold)]">{nombreFin}</span>
        </h1>
        <p className="mt-3 text-[var(--ink-soft)] text-[15px] max-w-sm mx-auto">
          {mesa
            ? 'Elegí y enviá el pedido a cocina desde tu mesa'
            : 'Armá el pedido y mandalo por WhatsApp'}
        </p>
        {mesa != null && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-[var(--gold)]/30 bg-[var(--gold)]/10 px-4 py-1.5 text-sm font-semibold text-[var(--gold)]">
            Mesa {mesa}
          </p>
        )}
        {!estado.abierta && (
          <p className="mt-4 mx-auto max-w-sm rounded-xl border border-[var(--warn)]/40 bg-[var(--warn)]/10 px-4 py-2.5 text-sm text-[var(--warn)]">
            {estado.mensaje} Podés mirar la carta igual.
          </p>
        )}
        {qrInvalido && (
          <p className="mt-4 mx-auto max-w-sm rounded-xl border border-[var(--line-soft)] bg-white/[0.03] px-4 py-2 text-xs text-[var(--ink-soft)]">
            Este link de mesa no es válido. Escaneá el QR que está en tu mesa o pedile ayuda al mozo.
          </p>
        )}
      </header>

      {mesa != null && <CartaHistorialMesa mesa={mesa} pedidos={historialMesa} />}

      <CartaPedido
        productos={productos}
        categorias={categorias}
        mesa={mesa}
        tokenMesa={tokenQr}
        whatsappConfigurado={whatsappConfigurado}
        recetas={recetas}
        promos={promos}
        agregadosHamburguesa={agregadosHamburguesa}
        agregadosPizzita={agregadosPizzita}
        totalMesa={historialMesa.reduce((a, v) => a + Number(v.total), 0)}
        cerrada={estado.abierta ? null : estado.mensaje}
      />

      <footer className="relative text-center px-5 pb-10 text-[11px] text-[var(--ink-mute)] space-y-4">
        <a href="https://vireondev.com" target="_blank" rel="noopener noreferrer" className="inline-flex justify-center opacity-70 hover:opacity-100">
          <Image src="/vireon-logo.svg" alt="Vireon" width={180} height={24} className="h-6 w-auto" />
        </a>
        {cfg.carta_modo === 'horario' && Object.keys(cfg.horarios).length > 0 && (
          <div className="space-y-0.5">
            <p className="uppercase tracking-wide text-[10px]">Horarios</p>
            {textoHorarios(cfg.horarios).map(l => <p key={l}>{l}</p>)}
          </div>
        )}
        {cfg.direccion && <p>{cfg.direccion}</p>}
        <p>Precios sujetos a cambio · Fotos provisionales · {cfg.nombre}</p>
      </footer>
    </div>
  )
}
