'use client'

import { useState } from 'react'
import Link from 'next/link'
import { guardarAgregadoDesdeForm, toggleAgregadoDesdeForm } from '@/app/actions/menu'
import {
  CAPAS_PARA_AGREGADO,
  GRUPOS_AGREGADO,
  type AgregadoDef,
} from '@/lib/armado'
import { pesos } from '@/lib/formato'
import { Campo, MensajeError } from '@/components/ui'
import BotonEliminar from '@/components/BotonEliminar'
import { eliminarAgregado } from '@/app/actions/eliminar'

const ORDEN_GRUPO: AgregadoDef['grupo'][] = ['aderezo', 'topping', 'extra']

export default function TablaAgregados({
  items,
  editando = null,
  nuevo = false,
  error = null,
}: {
  items: AgregadoDef[]
  editando?: AgregadoDef | null
  nuevo?: boolean
  error?: string | null
}) {
  const [verInactivos, setVerInactivos] = useState(true)
  const abierto = nuevo || editando != null

  return (
    <div className="space-y-7">
      <div className="flex justify-between items-center gap-3 flex-wrap">
        <div>
          <p className="text-sm text-[var(--ink-soft)]">
            Lo que se puede sumar o sacar al armar en caja. Precio y si se cobra por defecto.
          </p>
          <label className="flex items-center gap-1.5 text-xs text-[var(--ink-soft)] cursor-pointer mt-2">
            <input type="checkbox" checked={verInactivos} onChange={e => setVerInactivos(e.target.checked)} />
            Mostrar desactivados
          </label>
        </div>
        <Link href="/menu?vista=agregados&nuevo=1" className="btn btn-primary">+ Agregado</Link>
      </div>

      {abierto && (
        <form action={guardarAgregadoDesdeForm} className="card p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="h2">{editando ? `Editar ${editando.nombre}` : 'Nuevo agregado'}</h2>
            <Link href="/menu?vista=agregados" className="text-sm link">Cerrar</Link>
          </div>
          {editando && <input type="hidden" name="id" value={editando.id} />}
          <Campo label="Nombre">
            <input className="input" name="nombre" required defaultValue={editando?.nombre ?? ''} placeholder="Ej. Champiñones" />
          </Campo>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Campo label="Para">
              <select className="input" name="para" defaultValue={editando?.para ?? 'hamburguesa'}>
                <option value="hamburguesa">Hamburguesa</option>
                <option value="pizzita">Pizzita</option>
              </select>
            </Campo>
            <Campo label="Grupo">
              <select className="input" name="grupo" defaultValue={editando?.grupo ?? 'topping'}>
                {ORDEN_GRUPO.map(g => (
                  <option key={g} value={g}>{GRUPOS_AGREGADO[g]}</option>
                ))}
              </select>
            </Campo>
            <Campo label="Precio" ayuda="0 = sin cargo">
              <input className="input" name="precio" inputMode="decimal" required defaultValue={editando ? String(editando.precio) : ''} />
            </Campo>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Campo label={`Descuenta del stock${editando?.unidad ? ` (${editando.unidad})` : ''}`} ayuda="Cuánto del insumo lleva cada vez que se agrega">
              <input className="input" name="cantidad" inputMode="decimal" required defaultValue={editando?.cantidad != null ? String(editando.cantidad) : '1'} />
            </Campo>
            <Campo label="Capa visual" ayuda="Cómo se dibuja en el despiece">
              <select className="input" name="capa" defaultValue={editando?.capa ?? 'lechuga'}>
                {CAPAS_PARA_AGREGADO.map(c => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </Campo>
            <Campo label="Al sumarlo en caja">
              <select className="input" name="cobrar" defaultValue={editando ? (editando.cobrar_por_defecto ? '1' : '0') : '1'}>
                <option value="1">Se cobra</option>
                <option value="0">Va gratis</option>
              </select>
            </Campo>
          </div>
          <MensajeError error={error} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {editando && (
              <BotonEliminar
                className="mr-auto"
                que={`el agregado «${editando.nombre}» (las ventas pasadas no cambian)`}
                destino="/menu?vista=agregados"
                accion={() => eliminarAgregado(editando.id)}
              />
            )}
            <Link href="/menu?vista=agregados" className="btn">Cancelar</Link>
            <button type="submit" className="btn btn-primary">{editando ? 'Guardar' : 'Crear'}</button>
          </div>
        </form>
      )}

      {ORDEN_GRUPO.map(grupo => {
        const lista = items.filter(a => a.grupo === grupo && (verInactivos || a.activo))
        if (lista.length === 0) return null
        return (
          <div key={grupo}>
            <h2 className="eyebrow font-semibold mb-2.5">{GRUPOS_AGREGADO[grupo]}</h2>
            <div className="card overflow-x-auto">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>Nombre</th>
                    <th className="num">Precio</th>
                    <th className="num">Descuenta</th>
                    <th>Cobrar por defecto</th>
                    <th>Activo</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map(a => (
                    <tr key={a.id} className={a.activo ? '' : 'opacity-50'}>
                      <td>
                        <p className="font-medium">{a.nombre}</p>
                        <p className="text-[11px] text-[var(--ink-soft)]">
                          {a.para === 'pizzita' ? 'Pizzita' : 'Hamburguesa'} · {a.capa.replace(/_/g, ' ')}
                        </p>
                      </td>
                      <td className="num tabular font-semibold">{pesos(a.precio)}</td>
                      <td className="num tabular text-[var(--ink-soft)]">{a.cantidad != null ? `${a.cantidad} ${a.unidad ?? ''}` : '—'}</td>
                      <td>
                        <span className={`chip ${a.cobrar_por_defecto ? 'chip-ember' : 'chip-ok'}`}>
                          {a.cobrar_por_defecto ? 'Se cobra' : 'Gratis'}
                        </span>
                      </td>
                      <td>
                        <form action={toggleAgregadoDesdeForm}>
                          <input type="hidden" name="id" value={a.id} />
                          <input type="hidden" name="activo" value={a.activo ? '0' : '1'} />
                          <button type="submit" className={`chip ${a.activo ? 'chip-ok' : 'chip-neutral'} cursor-pointer`}>
                            {a.activo ? 'Sí' : 'No'}
                          </button>
                        </form>
                      </td>
                      <td className="text-right">
                        <Link href={`/menu?vista=agregados&editar=${a.id}`} className="btn btn-sm">Editar</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}

      <p className="text-xs text-[var(--ink-soft)]">
        En caja el tilde “Cobrar” se puede cambiar por pedido. Acá definís el valor y el default.
      </p>
    </div>
  )
}
