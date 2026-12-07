import Link from 'next/link'
import { getConfigLocal, whatsappLocal } from '@/lib/datos/config-local'
import { NOMBRES_DIA, ORDEN_DIAS, estadoCarta } from '@/lib/horario'
import { MAX_MESAS } from '@/lib/mesa'
import { guardarConfigLocal } from '@/app/actions/config-local'
import { MensajeError } from '@/components/ui'
import { SECCIONES_APAGABLES } from '@/lib/secciones'

export const dynamic = 'force-dynamic'

export default async function ConfiguracionPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams
  const cfg = await getConfigLocal()
  const estado = estadoCarta(cfg)
  const wa = whatsappLocal(cfg)
  const waDeEnv = !cfg.whatsapp && !!wa

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="h1">Configuración del local</h1>
        <p className="sub mt-1">Datos que ve el cliente en la carta y cuándo se pueden hacer pedidos online.</p>
      </div>

      <div className={`card px-5 py-3 text-sm ${estado.abierta ? '' : 'border-[var(--warn)]/40'}`}>
        <b className={estado.abierta ? 'text-[var(--ok)]' : 'text-[var(--warn)]'}>
          {estado.abierta ? 'La carta está tomando pedidos ahora.' : 'La carta no está tomando pedidos ahora.'}
        </b>
        {estado.mensaje && <span className="text-[var(--ink-soft)]"> El cliente ve: “{estado.mensaje}”</span>}{' '}
        <Link href="/carta" target="_blank" className="link">Ver carta</Link>
      </div>

      {sp.ok && <p className="text-sm text-[var(--ok)]">Guardado.</p>}
      <MensajeError error={sp.error} />

      <form action={guardarConfigLocal} className="space-y-5">
        <section className="card px-5 py-5 space-y-4">
          <p className="eyebrow">El local</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="label">Nombre</span>
              <input name="nombre" defaultValue={cfg.nombre} maxLength={60} required className="input" />
            </label>
            <label className="block">
              <span className="label">WhatsApp para pedidos</span>
              <input name="whatsapp" defaultValue={cfg.whatsapp ?? ''} placeholder="Ej. 381 512 3456" inputMode="tel" className="input" />
              <span className="text-[11px] text-[var(--ink-soft)]">
                {waDeEnv ? 'Ahora se usa el número cargado en el servidor. Si cargás uno acá, manda este.' : 'Los pedidos de la carta general llegan a este número.'}
              </span>
            </label>
            <label className="block sm:col-span-2">
              <span className="label">Dirección (opcional)</span>
              <input name="direccion" defaultValue={cfg.direccion ?? ''} maxLength={200} className="input" />
            </label>
            <label className="block">
              <span className="label">Mesas del salón</span>
              <input name="mesas" type="number" min={0} max={MAX_MESAS} defaultValue={cfg.mesas} className="input" />
              <span className="text-[11px] text-[var(--ink-soft)]">Si sumás mesas, imprimí los QR nuevos desde Menú › Carta y QR.</span>
            </label>
          </div>
        </section>

        <section className="card px-5 py-5 space-y-4">
          <p className="eyebrow">Pedidos desde la carta</p>
          <div className="space-y-2 text-sm">
            {[
              { v: 'abierta', t: 'Siempre', d: 'La carta toma pedidos a cualquier hora.' },
              { v: 'horario', t: 'Según el horario', d: 'Fuera de horario se puede mirar la carta pero no pedir.' },
              { v: 'cerrada', t: 'Pausada', d: 'Nadie puede pedir hasta que la vuelvas a abrir (cocina llena, feriado).' },
            ].map(o => (
              <label key={o.v} className="flex items-start gap-2.5 cursor-pointer">
                <input type="radio" name="carta_modo" value={o.v} defaultChecked={cfg.carta_modo === o.v} className="mt-1" />
                <span><b>{o.t}</b> <span className="text-[var(--ink-soft)]">· {o.d}</span></span>
              </label>
            ))}
          </div>

          <div>
            <p className="label">Horario de atención</p>
            <p className="text-[11px] text-[var(--ink-soft)] mb-2">
              Hasta dos turnos por día. Si cierra después de medianoche poné la hora igual (ej. 20:00 a 01:00). Día vacío = cerrado.
            </p>
            <div className="divide-y divide-[var(--line-soft)]">
              {ORDEN_DIAS.map(d => {
                const t = cfg.horarios[String(d)] ?? []
                return (
                  <div key={d} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                    <span className="w-24 font-medium">{NOMBRES_DIA[d]}</span>
                    {[1, 2].map(n => (
                      <span key={n} className="flex items-center gap-1.5">
                        {n === 2 && <span className="text-[var(--ink-soft)] text-xs">y</span>}
                        <input type="time" name={`d${d}_abre${n}`} defaultValue={t[n - 1]?.abre ?? ''} className="input input-sm w-[7.5rem]" aria-label={`${NOMBRES_DIA[d]} abre turno ${n}`} />
                        <span className="text-[var(--ink-soft)] text-xs">a</span>
                        <input type="time" name={`d${d}_cierra${n}`} defaultValue={t[n - 1]?.cierra ?? ''} className="input input-sm w-[7.5rem]" aria-label={`${NOMBRES_DIA[d]} cierra turno ${n}`} />
                      </span>
                    ))}
                  </div>
                )
              })}
            </div>
          </div>

          <label className="block">
            <span className="label">Mensaje extra cuando está cerrada (opcional)</span>
            <input name="mensaje_cerrado" defaultValue={cfg.mensaje_cerrado ?? ''} maxLength={200} placeholder="Ej. Por WhatsApp te respondemos al abrir." className="input" />
          </label>
        </section>

        <section id="secciones" className="card px-5 py-5 space-y-4 scroll-mt-6">
          <div>
            <p className="eyebrow">Secciones del panel</p>
            <p className="text-[11px] text-[var(--ink-soft)] mt-1">
              Destildá las que el local no usa: quedan en gris en el menú y nadie puede entrar. No se borra nada y las ventas siguen
              funcionando igual. Dashboard, Ventas, Menú, Configuración y Usuarios siempre están.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
            {SECCIONES_APAGABLES.map(sec => (
              <label key={sec.id} className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" name={`seccion_${sec.id}`} value="1" defaultChecked={!cfg.secciones_off.includes(sec.id)} />
                <span>{sec.label}</span>
              </label>
            ))}
          </div>
        </section>

        <button type="submit" className="btn btn-ember">Guardar</button>
      </form>
    </div>
  )
}
