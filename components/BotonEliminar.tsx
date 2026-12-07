'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Borrado definitivo con confirmación. Si el servidor lo rechaza (tiene historial),
 * muestra el motivo y la alternativa (normalmente, desactivar).
 */
export default function BotonEliminar({
  accion,
  que,
  destino,
  className = '',
}: {
  accion: () => Promise<{ ok?: true; error?: string }>
  /** "el producto La Sazón" */
  que: string
  /** A dónde ir después de borrar */
  destino: string
  className?: string
}) {
  const router = useRouter()
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendiente, start] = useTransition()

  if (error) {
    return (
      <div className={`text-xs space-y-1 ${className}`}>
        <p className="text-[var(--warn)]">{error}</p>
        <button type="button" className="link" onClick={() => setError(null)}>Entendido</button>
      </div>
    )
  }

  if (!confirmando) {
    return (
      <button type="button" onClick={() => setConfirmando(true)} className={`text-xs text-[var(--danger)] hover:underline ${className}`}>
        Eliminar
      </button>
    )
  }

  return (
    <span className={`inline-flex flex-wrap items-center gap-2 text-xs ${className}`}>
      <span>¿Borrar {que}? No se puede deshacer.</span>
      <button
        type="button"
        disabled={pendiente}
        className="btn btn-sm bg-[var(--danger)] text-white"
        onClick={() => start(async () => {
          const r = await accion()
          if (r.error) { setConfirmando(false); setError(r.error); return }
          router.push(destino)
          router.refresh()
        })}
      >
        {pendiente ? 'Borrando…' : 'Sí, borrar'}
      </button>
      <button type="button" className="btn btn-sm" onClick={() => setConfirmando(false)}>No</button>
    </span>
  )
}
