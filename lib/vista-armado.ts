import type { Tamano } from '@/lib/catalogo'
import type { CapaVisual } from '@/lib/armado'

/** De arriba hacia abajo, igual que el armado de la receta. */
const ARRIBA: CapaVisual[] = [
  'lechuga', 'tomate',
  'cebolla_morada', 'cebolla_caramelizada', 'cebolla_pluma', 'cebolla', 'pepinos',
  'huevo', 'aros', 'crispy', 'panceta',
]
const SALSAS: CapaVisual[] = ['salsa_triple', 'salsa_sazon', 'salsa_panceta', 'bbq', 'mostaza']
const PIZZA: CapaVisual[] = [
  'oliva', 'albahaca', 'cherry', 'morrones', 'jamon', 'pepperoni',
  'cebolla_pluma', 'cebolla', 'nueces', 'parmesano', 'azul', 'muzza', 'tomate',
]

export type PiezaVista = {
  capa: CapaVisual
  etiqueta: string
  /** La de la receta se repite con cada medallón. El extra entra una sola vez. */
  origen: 'receta' | 'extra'
  id?: string
}

export type CapaDibujo = { capa: CapaVisual; etiqueta: string; id?: string }

function puesto(orden: readonly string[], capa: string) {
  const i = orden.indexOf(capa)
  return i === -1 ? 80 : i
}

/** Pan, toppings, medallones según el tamaño, salsas y pan de abajo. */
export function vistaHamburguesa(tamano: Tamano, piezas: PiezaVista[]): CapaDibujo[] {
  const veces = tamano === 'triple' ? 3 : tamano === 'doble' ? 2 : 1
  const arriba = piezas
    .filter(p => !SALSAS.includes(p.capa) && p.capa !== 'cheddar' && p.capa !== 'carne')
    .sort((a, b) => puesto(ARRIBA, a.capa) - puesto(ARRIBA, b.capa))
  const cheddarReceta = piezas.filter(p => p.capa === 'cheddar' && p.origen === 'receta')
  const cheddarExtra = piezas.filter(p => p.capa === 'cheddar' && p.origen === 'extra')
  const salsas = piezas
    .filter(p => SALSAS.includes(p.capa))
    .sort((a, b) => puesto(SALSAS, a.capa) - puesto(SALSAS, b.capa))

  const out: CapaDibujo[] = [{ capa: 'pan_arriba', etiqueta: 'Pan (tapa)' }]
  for (const p of arriba) out.push({ capa: p.capa, etiqueta: p.etiqueta, id: p.id })
  for (let v = 0; v < veces; v++) {
    for (const q of cheddarReceta) out.push({ capa: q.capa, etiqueta: q.etiqueta, id: q.id })
    if (v === 0) for (const q of cheddarExtra) out.push({ capa: q.capa, etiqueta: q.etiqueta, id: q.id })
    out.push({ capa: 'carne', etiqueta: 'Carne' })
  }
  for (const s of salsas) out.push({ capa: s.capa, etiqueta: s.etiqueta, id: s.id })
  out.push({ capa: 'pan_abajo', etiqueta: 'Pan (base)' })
  return out
}

/** De arriba (lo que se ve) hacia la masa. */
export function vistaPizza(piezas: PiezaVista[]): CapaDibujo[] {
  const resto = piezas
    .filter(p => p.capa !== 'masa' && p.capa !== 'salsa_tomate' && p.capa !== 'caja')
    .sort((a, b) => puesto(PIZZA, a.capa) - puesto(PIZZA, b.capa))
  return [
    ...resto.map(p => ({ capa: p.capa, etiqueta: p.etiqueta, id: p.id })),
    { capa: 'salsa_tomate', etiqueta: 'Salsa de tomate' },
    { capa: 'masa', etiqueta: 'Masa' },
  ]
}
