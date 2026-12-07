import 'server-only'
import { q } from '@/lib/db'
import type { CapaVisual, LineaReceta } from '@/lib/armado'

/** La capa es solo el dibujo del armado. El nombre y la cantidad salen de la base. */
export function capaDe(nombre: string): CapaVisual {
  const n = nombre.toLowerCase()
  if (n.includes('salsa') && n.includes('panceta')) return 'salsa_panceta'
  if (n.includes('panceta') || n.includes('bacon')) return 'panceta'
  if (n.includes('pan')) return 'pan_abajo'
  if (n.includes('bollo') || n.includes('carne')) return 'carne'
  if (n.includes('caja')) return 'caja'
  if (n.includes('masa')) return 'masa'
  if (n.includes('cheddar')) return 'cheddar'
  if (n.includes('panceta')) return 'panceta'
  if (n.includes('huevo')) return 'huevo'
  if (n.includes('lechuga')) return 'lechuga'
  if (n.includes('cherry')) return 'cherry'
  if (n.includes('morada')) return 'cebolla_morada'
  if (n.includes('crispy')) return 'crispy'
  if (n.includes('aros')) return 'aros'
  if (n.includes('cebolla')) return 'cebolla'
  if (n.includes('pepino')) return 'pepinos'
  if (n.includes('barbacoa')) return 'bbq'
  if (n.includes('sazón') || n.includes('sazon')) return 'salsa_sazon'
  if (n.includes('mostaza')) return 'mostaza'
  if (n.includes('salsa de tomate')) return 'salsa_tomate'
  if (n.includes('triple')) return 'salsa_triple'
  if (n.includes('tomate')) return 'tomate'
  if (n.includes('muzza')) return 'muzza'
  if (n.includes('parmesano')) return 'parmesano'
  if (n.includes('azul')) return 'azul'
  if (n.includes('jamón') || n.includes('jamon')) return 'jamon'
  if (n.includes('pepperoni')) return 'pepperoni'
  if (n.includes('albahaca')) return 'albahaca'
  if (n.includes('morr')) return 'morrones'
  if (n.includes('nuez')) return 'nueces'
  if (n.includes('oliva')) return 'oliva'
  return 'cebolla'
}

export async function recetasCaja(): Promise<Record<string, LineaReceta[]>> {
  const filas = await q<{
    producto_id: string
    insumo_id: string
    nombre: string
    cant_simple: number
    cant_doble: number
    cant_triple: number
  }>(
    `select r.producto_id, r.insumo_id, i.nombre,
            r.cant_simple, r.cant_doble, r.cant_triple
       from receta_items r
       join insumos i on i.id = r.insumo_id
       join productos p on p.id = r.producto_id
      where p.activo
      order by p.nombre, i.nombre`,
  )

  const porProducto: Record<string, LineaReceta[]> = {}
  for (const f of filas) {
    const capa = capaDe(f.nombre)
    const linea: LineaReceta = {
      insumo_id: f.insumo_id,
      capa,
      etiqueta: f.nombre,
      cant_simple: Number(f.cant_simple),
      cant_doble: Number(f.cant_doble),
      cant_triple: Number(f.cant_triple),
      escala_con_tamano: capa === 'carne' || capa === 'cheddar',
    }
    ;(porProducto[f.producto_id] ??= []).push(linea)
  }
  return porProducto
}
