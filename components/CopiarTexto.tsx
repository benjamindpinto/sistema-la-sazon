'use client'

import { useState } from 'react'

/** Botón que copia un texto al portapapeles (para pegarlo en WhatsApp). */
export default function CopiarTexto({ texto, label = 'Copiar resumen' }: { texto: string; label?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      className="btn btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto)
          setOk(true)
          setTimeout(() => setOk(false), 2000)
        } catch {
          window.prompt('Copiá el texto:', texto)
        }
      }}
    >
      {ok ? 'Copiado ✓' : label}
    </button>
  )
}
