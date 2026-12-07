import PuntoDeVenta from '@/components/PuntoDeVenta'
import { TAMANOS, type Tamano } from '@/lib/catalogo'
import { itemsPromos, listarAgregados } from '@/lib/datos/menu'
import { recetasCaja } from '@/lib/datos/recetas'
import { datosCaja } from '@/lib/datos/ventas'
import { listarProduccion } from '@/lib/datos/stock'
import { leerTicket, resolverTicket } from '@/lib/ticket-caja'
import { clienteCajaPorId } from '@/app/actions/ventas'
import { cajaAbierta } from '@/lib/datos/caja'
import { getConfigLocal } from '@/lib/datos/config-local'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

export default async function NuevaVentaPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; armar?: string; tamano?: string; reemplazar?: string; error?: string; cliente?: string }>
}) {
  const sp = await searchParams
  const [{ productos, fidelidad }, produccion, recetas, agregadosHamburguesa, agregadosPizzita, promos] = await Promise.all([
    datosCaja(),
    listarProduccion(),
    recetasCaja(),
    listarAgregados('hamburguesa', false),
    listarAgregados('pizzita', false),
    itemsPromos(),
  ])
  const [caja, cfg] = await Promise.all([cajaAbierta(), getConfigLocal()])

  const alcance: Record<string, Partial<Record<string, number | null>>> = {}
  for (const f of produccion) {
    alcance[f.id] ??= {}
    alcance[f.id][f.tamano] = f.posibles
  }

  const productoArmar = productos.find(p => p.id === sp.armar) ?? null
  const tamano = (TAMANOS as string[]).includes(sp.tamano ?? '') ? sp.tamano as Tamano : 'simple'
  const lineasTicket = await leerTicket()
  const { vista } = await resolverTicket(lineasTicket)
  const clienteInicial = sp.cliente ? await clienteCajaPorId(sp.cliente) : null
  const reemplazar = Number.isInteger(Number(sp.reemplazar)) ? Number(sp.reemplazar) : undefined

  return (
    <div className="space-y-5">
      <div>
        <h1 className="h1">Nueva venta</h1>
        <p className="sub mt-1">En hamburguesas, pizzas y promos podés armar: sacar lo que lleva, agregar y decidir si se cobra.</p>
      </div>
      {!caja && (
        <div className="card px-5 py-3 bg-[var(--warn-bg)] border-[var(--warn)]/30 text-sm">
          <b className="text-[var(--warn)]">No hay caja abierta.</b> Las ventas se registran igual, pero abrila para poder cerrar el turno con el arqueo.{' '}
          <Link href="/caja" className="link">Abrir caja</Link>
        </div>
      )}
      <PuntoDeVenta
        productos={productos}
        alcance={alcance}
        fidelidad={fidelidad}
        recetas={recetas}
        promos={promos}
        agregadosHamburguesa={agregadosHamburguesa}
        agregadosPizzita={agregadosPizzita}
        categoriaInicial={sp.cat}
        armarInicial={productoArmar ? { producto: productoArmar, tamano } : null}
        ticket={vista}
        lineasTicket={lineasTicket}
        reemplazar={reemplazar}
        errorInicial={sp.error}
        clienteInicial={clienteInicial}
        mesas={cfg.mesas}
      />
      <script dangerouslySetInnerHTML={{ __html: `
(function () {
  function pesos(n) {
    return '$' + Math.round(n).toLocaleString('es-AR')
  }
  function sync(form) {
    var root = form.querySelector('[data-vista-root]')
    if (!root) return
    root.querySelectorAll('[data-vista]').forEach(function (row) {
      var id = row.getAttribute('data-vista')
      if (!id || id === 'fijo') { row.hidden = false; return }
      var lleva = form.querySelector('input[name="lleva"][value="' + CSS.escape(id) + '"]')
      var extra = form.querySelector('input[name="extra"][value="' + CSS.escape(id) + '"]')
      row.hidden = !((lleva && lleva.checked) || (extra && extra.checked))
    })
    var base = Number(form.getAttribute('data-base') || 0)
    var resto = Number(form.getAttribute('data-resto') || 0)
    var suma = 0
    form.querySelectorAll('input[name="extra"]:checked').forEach(function (el) {
      var precio = Number(el.getAttribute('data-precio') || 0)
      var cobrar = form.querySelector('input[name="cobrar"][value="' + CSS.escape(el.value) + '"]')
      if (precio > 0 && (!cobrar || cobrar.checked)) suma += precio
    })
    var linea = form.querySelector('[data-total-linea]')
    var ticket = form.querySelector('[data-total-ticket]')
    var desglose = form.querySelector('[data-desglose]')
    var extrasEl = form.querySelector('[data-total-extras]')
    if (linea) linea.textContent = pesos(base + suma)
    if (extrasEl) extrasEl.textContent = pesos(suma)
    if (desglose) desglose.hidden = suma <= 0
    if (ticket) ticket.textContent = pesos(resto + base + suma)
  }
  document.addEventListener('change', function (e) {
    var t = e.target
    if (!t || !t.form || !t.form.querySelector('[data-vista-root]')) return
    sync(t.form)
  })
})()
` }} />
    </div>
  )
}
