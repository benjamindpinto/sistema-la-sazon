import Link from 'next/link'

/** Se muestra en lugar de una sección apagada desde Configuración. */
export default function SeccionDesactivada({ nombre, puedeActivar }: { nombre: string; puedeActivar: boolean }) {
  return (
    <div className="card px-6 py-10 max-w-lg mx-auto text-center space-y-3 mt-10">
      <p className="eyebrow">Sección desactivada</p>
      <h1 className="h2">{nombre}</h1>
      <p className="text-sm text-[var(--ink-soft)]">
        {puedeActivar
          ? 'Está apagada para este local. Podés volver a activarla cuando quieras; los datos siguen guardados.'
          : 'El dueño la desactivó para este local.'}
      </p>
      {puedeActivar && <Link href="/configuracion#secciones" className="btn btn-sm inline-flex">Ir a Configuración</Link>}
    </div>
  )
}
