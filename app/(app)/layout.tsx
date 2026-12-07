import { headers } from 'next/headers'
import Sidebar from '@/components/Sidebar'
import SeccionDesactivada from '@/components/SeccionDesactivada'
import TiempoReal from '@/components/TiempoReal'
import { verifySession } from '@/lib/dal'
import { q1 } from '@/lib/db'
import { getConfigLocal } from '@/lib/datos/config-local'
import { configTiempoReal, esBaseLocal } from '@/lib/entorno'
import { seccionApagada } from '@/lib/secciones'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const sesion = await verifySession()
  const [fila, cfg, h] = await Promise.all([
    q1<{ stock_bajo: number; compras: number; ventas: number }>(`
      select
        (select count(*) from insumos where activo and stock_actual <= stock_minimo) as stock_bajo,
        (select count(*) from compras where estado = 'recibida' and not pagada) as compras,
        (select count(*) from pedidos where estado in ('pendiente','en_preparacion','en_camino')) as ventas
    `),
    getConfigLocal(),
    headers(),
  ])
  const contadores = {
    stockBajo: Number(fila?.stock_bajo ?? 0),
    comprasSinPagar: Number(fila?.compras ?? 0),
    ventasEnCurso: Number(fila?.ventas ?? 0),
  }
  const apagada = seccionApagada(h.get('x-ruta') ?? '', cfg.secciones_off)
  // Sólo en desarrollo: contra qué base está trabajando el panel.
  const base = process.env.NODE_ENV === 'production' ? null : esBaseLocal() ? 'local' : 'nube'

  return (
    <div className="min-h-screen md:flex">
      <Sidebar
        contadores={contadores}
        usuario={{ nombre: sesion.nombre, usuario: sesion.usuario, rol: sesion.rol }}
        apagadas={cfg.secciones_off}
        base={base}
      />
      <main className="flex-1 min-w-0 px-4 py-6 md:px-9 md:py-9">
        <div className="max-w-6xl mx-auto anim-fade-in">
          {apagada ? <SeccionDesactivada nombre={apagada.label} puedeActivar={sesion.rol === 'dueno'} /> : children}
        </div>
      </main>
      <TiempoReal config={configTiempoReal()} />
    </div>
  )
}
