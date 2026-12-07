import { requireRol } from '@/lib/dal'
import { q } from '@/lib/db'
import { fecha } from '@/lib/formato'
import { ROLES, type Rol } from '@/lib/permisos'
import { actualizarUsuario, cambiarClave, crearUsuario } from '@/app/actions/usuarios'
import { MensajeError } from '@/components/ui'
import { USUARIO_AYUDA } from '@/lib/usuario'

export const dynamic = 'force-dynamic'

const OK: Record<string, string> = {
  creado: 'Usuario creado. Pasale el usuario y la contraseña para que entre.',
  guardado: 'Cambios guardados. Si le cambiaste el rol, el usuario o lo desactivaste y tenía la sesión abierta, tiene que volver a entrar.',
  clave: 'Contraseña cambiada. Tiene que volver a entrar con la nueva.',
}

export default async function UsuariosPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const yo = await requireRol('dueno')
  const sp = await searchParams
  const usuarios = await q<{ id: string; usuario: string; nombre: string | null; rol: Rol; activo: boolean; creado_en: string }>(
    `select id, usuario, nombre, rol, activo, creado_en from usuarios order by activo desc, rol, coalesce(nombre, usuario)`,
  )

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="h1">Usuarios</h1>
        <p className="sub mt-1">Cada persona con su usuario y su rol. Así el cajero no ve costos y la cocina sólo ve sus pedidos.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(Object.keys(ROLES) as Rol[]).map(r => (
          <div key={r} className="card px-4 py-3">
            <p className="font-semibold text-sm">{ROLES[r].label}</p>
            <p className="text-xs text-[var(--ink-soft)] mt-0.5">{ROLES[r].descripcion}</p>
          </div>
        ))}
      </div>

      {sp.ok && OK[sp.ok] && <p className="text-sm text-[var(--ok)]">{OK[sp.ok]}</p>}
      <MensajeError error={sp.error} />

      <div className="card">
        <div className="card-head"><h2 className="h2">Equipo</h2></div>
        <ul className="divide-y divide-[var(--paper-line)]">
          {usuarios.map(u => {
            const soyYo = u.id === yo.userId
            return (
              <li key={u.id} className={`px-5 py-3.5 space-y-2 ${u.activo ? '' : 'opacity-60'}`}>
                <p className="font-medium text-sm">
                  {u.nombre ?? u.usuario} {soyYo && <span className="chip chip-neutral ml-1">Vos</span>}
                  {!u.activo && <span className="chip chip-danger ml-1">Desactivado</span>}
                  <span className="text-xs text-[var(--ink-soft)] font-normal"> · desde {fecha(u.creado_en)}</span>
                </p>
                <form action={actualizarUsuario} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={u.id} />
                  <input name="nombre" defaultValue={u.nombre ?? ''} placeholder="Nombre" maxLength={60} className="input input-sm w-36" aria-label="Nombre" />
                  <input name="usuario" defaultValue={u.usuario} required pattern="[A-Za-z0-9._\-]{3,30}" title={USUARIO_AYUDA} autoCapitalize="none" spellCheck={false} className="input input-sm w-40" aria-label="Usuario" />
                  {soyYo ? (
                    <>
                      <input type="hidden" name="rol" value={u.rol} />
                      <input type="hidden" name="activo" value="1" />
                      <span className="text-xs text-[var(--ink-soft)]">{ROLES[u.rol].label} · activo</span>
                    </>
                  ) : (
                    <>
                      <select name="rol" defaultValue={u.rol} className="input input-sm w-auto" aria-label="Rol">
                        {(Object.keys(ROLES) as Rol[]).map(r => <option key={r} value={r}>{ROLES[r].label}</option>)}
                      </select>
                      <select name="activo" defaultValue={u.activo ? '1' : '0'} className="input input-sm w-auto" aria-label="Estado">
                        <option value="1">Activo</option>
                        <option value="0">Desactivado</option>
                      </select>
                    </>
                  )}
                  <button type="submit" className="btn btn-sm">Guardar</button>
                </form>
                <details className="text-xs">
                  <summary className="cursor-pointer text-[var(--ink-soft)]">Cambiar contraseña</summary>
                  <form action={cambiarClave} className="flex flex-wrap items-center gap-2 mt-2">
                    <input type="hidden" name="id" value={u.id} />
                    <input name="clave" type="password" minLength={8} required placeholder="Nueva contraseña (mín. 8)" autoComplete="new-password" className="input input-sm w-56" />
                    <button type="submit" className="btn btn-sm">Cambiar</button>
                    {soyYo && <span className="text-[var(--ink-soft)]">Después vas a tener que volver a entrar.</span>}
                  </form>
                </details>
              </li>
            )
          })}
        </ul>
      </div>

      <form action={crearUsuario} className="card px-5 py-5 space-y-3">
        <p className="eyebrow">Nuevo usuario</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block"><span className="label">Nombre</span><input name="nombre" maxLength={60} className="input" placeholder="Ej. Juli" /></label>
          <label className="block"><span className="label">Usuario (para entrar)</span><input name="usuario" required pattern="[A-Za-z0-9._\-]{3,30}" title={USUARIO_AYUDA} autoCapitalize="none" spellCheck={false} className="input" autoComplete="off" placeholder="Ej. juli" /></label>
          <label className="block">
            <span className="label">Rol</span>
            <select name="rol" defaultValue="cajero" className="input">
              {(Object.keys(ROLES) as Rol[]).map(r => <option key={r} value={r}>{ROLES[r].label}</option>)}
            </select>
          </label>
          <label className="block"><span className="label">Contraseña inicial</span><input name="clave" type="password" minLength={8} required className="input" autoComplete="new-password" /></label>
        </div>
        <button type="submit" className="btn btn-ember">Crear usuario</button>
      </form>
    </div>
  )
}
