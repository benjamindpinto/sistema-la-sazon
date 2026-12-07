import Link from 'next/link'
import { labelCategoria } from '@/lib/catalogo'
import { pesos } from '@/lib/formato'

export type ProductoRanking = {
  id: string
  nombre: string
  categoria: string
  total: number
  ingresos: number
}

const MEDALLAS = [
  { puesto: 1, metal: 'Oro', color: '#fce4b4', alto: 'h-28' },
  { puesto: 2, metal: 'Plata', color: '#c9cdd4', alto: 'h-20' },
  { puesto: 3, metal: 'Bronce', color: '#c4895a', alto: 'h-16' },
] as const

function Medalla({ puesto, color }: { puesto: number; color: string }) {
  return (
    <span
      className="inline-flex items-center justify-center w-7 h-7 rounded-full text-[12px] font-bold tabular shrink-0"
      style={{ background: color, color: '#1a1612', boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 28%, transparent)` }}
      aria-label={`Puesto ${puesto}`}
    >
      {puesto}
    </span>
  )
}

export default function PodioVendidos({ productos }: { productos: ProductoRanking[] }) {
  const top = productos.slice(0, 3)
  const podio = [top[1], top[0], top[2]]

  return (
    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px] gap-0">
      <ol className="divide-y divide-[var(--line-soft)]">
        {productos.map((pr, i) => (
          <li key={pr.id} className="px-5 py-3 flex items-center gap-3">
            {i < 3 ? (
              <Medalla puesto={i + 1} color={MEDALLAS[i].color} />
            ) : (
              <span className="w-7 text-center text-xs tabular font-semibold text-[var(--ink-mute)]">{i + 1}</span>
            )}
            <div className="min-w-0 flex-1">
              <Link href={`/menu/${pr.id}`} className="text-sm font-semibold hover:text-[var(--gold)] transition-colors">
                {pr.nombre}
              </Link>
              <p className="text-[11px] text-[var(--ink-soft)]">{labelCategoria(pr.categoria)}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-sm font-semibold tabular">{pr.total}</p>
              <p className="text-[11px] text-[var(--ink-soft)] tabular">{pesos(pr.ingresos)}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="border-t lg:border-t-0 lg:border-l border-[var(--line-soft)] px-4 py-5 flex flex-col justify-end">
        <p className="eyebrow text-center mb-4">Podio</p>
        <div className="flex items-end justify-center gap-2">
          {podio.map((pr, idx) => {
            if (!pr) return <div key={idx} className="w-20" />
            const meta = MEDALLAS[pr === top[0] ? 0 : pr === top[1] ? 1 : 2]
            return (
              <div key={pr.id} className="w-[5.4rem] flex flex-col items-center gap-1.5">
                <Medalla puesto={meta.puesto} color={meta.color} />
                <p className="text-[11px] font-semibold text-center leading-tight line-clamp-2 min-h-[2rem]">{pr.nombre}</p>
                <p className="text-[10px] tabular text-[var(--ink-soft)]">{pr.total} u.</p>
                <div
                  className={`w-full ${meta.alto} rounded-t-lg flex items-end justify-center pb-2`}
                  style={{ background: `color-mix(in srgb, ${meta.color} 28%, transparent)` }}
                >
                  <span className="text-[10px] font-bold tracking-wide" style={{ color: meta.color }}>{meta.metal}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
