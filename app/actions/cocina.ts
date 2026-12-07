'use server'

import { verifySession } from '@/lib/dal'
import { pedidosCocina, type PedidoCocina } from '@/lib/datos/cocina'

/** La pantalla de cocina lo pide cada pocos segundos. */
export async function datosCocina(): Promise<PedidoCocina[]> {
  await verifySession()
  return pedidosCocina()
}
