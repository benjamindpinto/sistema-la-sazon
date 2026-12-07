'use client'

/** Barras de los últimos 7 días, al estilo de Insights: sin ejes, el día de hoy en dorado. */
export default function InsightsSemana({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(1, ...data.map(d => d.value))

  return (
    <div className="flex items-end justify-between gap-1.5 sm:gap-3 h-full px-2 pb-1">
      {data.map((d, i) => {
        const hoy = i === data.length - 1
        const alto = Math.max(10, Math.round((d.value / max) * 100))
        return (
          <div key={`${d.label}-${i}`} className="flex-1 min-w-0 h-full flex flex-col items-center justify-end gap-2">
            <span className={`text-[11px] tabular font-semibold ${hoy ? 'text-[var(--gold)]' : 'text-[var(--ink-soft)]'}`}>
              {d.value}
            </span>
            <div className="w-full flex-1 flex items-end justify-center min-h-0">
              <div
                className="w-full max-w-9 rounded-t-md"
                style={{
                  height: `${alto}%`,
                  background: hoy ? 'var(--gold)' : 'rgba(252, 228, 180, 0.28)',
                }}
              />
            </div>
            <span className={`text-[11px] font-semibold tracking-wide ${hoy ? 'text-[var(--gold)]' : 'text-[var(--ink-mute)]'}`}>
              {d.label}
            </span>
          </div>
        )
      })}
    </div>
  )
}
