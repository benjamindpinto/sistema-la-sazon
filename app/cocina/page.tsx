import type { Metadata } from 'next'
import { verifySession } from '@/lib/dal'
import { pedidosCocina } from '@/lib/datos/cocina'
import { getConfigLocal } from '@/lib/datos/config-local'
import { configTiempoReal } from '@/lib/entorno'
import PantallaCocina from '@/components/PantallaCocina'
import SeccionDesactivada from '@/components/SeccionDesactivada'
import TiempoReal from '@/components/TiempoReal'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Cocina · La Sazón' }

export default async function CocinaPage() {
  const { rol } = await verifySession()
  const cfg = await getConfigLocal()
  if (cfg.secciones_off.includes('cocina')) {
    return (
      <div className="px-4">
        <SeccionDesactivada nombre="Pantalla de cocina" puedeActivar={rol === 'dueno'} />
      </div>
    )
  }
  const pedidos = await pedidosCocina()
  return (
    <>
      <PantallaCocina inicial={pedidos} soloCocina={rol === 'cocina'} />
      {/* Cocina trae sus propios datos: sólo escucha el aviso, no recarga la página */}
      <TiempoReal config={configTiempoReal()} refrescar={false} />
    </>
  )
}
