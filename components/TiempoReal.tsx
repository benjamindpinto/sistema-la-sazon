'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** Evento de ventana que se dispara con cada aviso (para pantallas con datos propios, como Cocina). */
export const EVENTO_CAMBIO = 'lasazon:cambio'
const CANAL = 'lasazon:cambios'
/** Varios avisos seguidos (una venta toca pedidos, ítems, caja, stock) se juntan en una sola recarga. */
const ESPERA_MS = 500

let cliente: SupabaseClient | null = null
function obtenerCliente(url: string, key: string) {
  cliente ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return cliente
}

/**
 * Escucha el canal de avisos de la base (ver migración tiempo_real) y recarga los datos
 * del servidor cuando algo cambia. Los avisos no traen datos: sólo "cambió tal tabla".
 * refrescar=false: no recarga la página, sólo dispara EVENTO_CAMBIO.
 */
export default function TiempoReal({ config, refrescar = true }: { config: { url: string; key: string } | null; refrescar?: boolean }) {
  const router = useRouter()
  // Strings (no el objeto): cada recarga trae un objeto nuevo y no hay que resuscribirse por eso.
  const url = config?.url
  const key = config?.key

  useEffect(() => {
    if (!url || !key) return
    const supabase = obtenerCliente(url, key)
    let timer: ReturnType<typeof setTimeout> | null = null
    let pendiente = false
    let conectadoAntes = false

    const aplicar = () => {
      pendiente = false
      window.dispatchEvent(new Event(EVENTO_CAMBIO))
      if (refrescar) router.refresh()
    }
    const programar = () => {
      // Con la pestaña oculta no se recarga: se hace una sola vez al volver.
      if (document.hidden) { pendiente = true; return }
      if (timer) clearTimeout(timer)
      timer = setTimeout(aplicar, ESPERA_MS)
    }
    const alVolver = () => { if (!document.hidden && pendiente) aplicar() }

    const canal = supabase
      .channel(CANAL)
      .on('broadcast', { event: 'cambio' }, programar)
      .subscribe(estado => {
        if (estado === 'SUBSCRIBED') {
          // Si se cortó y volvió, pudo perderse algún aviso: se recarga una vez.
          if (conectadoAntes) programar()
          conectadoAntes = true
        }
      })
    document.addEventListener('visibilitychange', alVolver)

    return () => {
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', alVolver)
      void supabase.removeChannel(canal)
    }
  }, [url, key, refrescar, router])

  return null
}
