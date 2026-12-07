/** Tipos y helpers del armado de productos (recetas, capas visuales, agregados). */

/** Capas visuales vectoriales (orden 0 = arriba, como el despiece McD). */
export type CapaVisual =
  | 'pan_arriba'
  | 'pan_abajo'
  | 'carne'
  | 'cheddar'
  | 'panceta'
  | 'huevo'
  | 'lechuga'
  | 'tomate'
  | 'cebolla'
  | 'cebolla_morada'
  | 'cebolla_caramelizada'
  | 'cebolla_pluma'
  | 'crispy'
  | 'aros'
  | 'pepinos'
  | 'salsa_triple'
  | 'salsa_sazon'
  | 'salsa_panceta'
  | 'bbq'
  | 'mostaza'
  | 'masa'
  | 'salsa_tomate'
  | 'muzza'
  | 'azul'
  | 'parmesano'
  | 'jamon'
  | 'pepperoni'
  | 'cherry'
  | 'albahaca'
  | 'morrones'
  | 'nueces'
  | 'oliva'
  | 'caja'

export type LineaReceta = {
  insumo_id: string
  capa: CapaVisual
  etiqueta: string
  cant_simple: number
  cant_doble: number
  cant_triple: number
  /** Si true, en doble/triple se repite la capa visual (carne, cheddar entre medio). */
  escala_con_tamano?: boolean
}

/** Extras / toppings disponibles al armar en caja. */
export type AgregadoDef = {
  id: string
  nombre: string
  /** Precio unitario si se marca “cobrar”. */
  precio: number
  /** Aderezos suelen ir gratis por defecto; toppings se cobran. */
  cobrar_por_defecto: boolean
  capa: CapaVisual
  grupo: 'aderezo' | 'topping' | 'extra'
  activo: boolean
  /** Hamburguesa o pizzita. En la caja se filtra por esto. */
  para?: 'hamburguesa' | 'pizzita'
  /** Cuánto del insumo descuenta del stock cada vez que se agrega (en la unidad del insumo). */
  cantidad?: number
  /** Unidad del insumo (fetas, g, unidad...) */
  unidad?: string
}

export const GRUPOS_AGREGADO: Record<AgregadoDef['grupo'], string> = {
  aderezo: 'Aderezos',
  topping: 'Toppings',
  extra: 'Extras',
}

export const CAPAS_PARA_AGREGADO: { id: CapaVisual; label: string }[] = [
  { id: 'salsa_triple', label: 'Salsa triple' },
  { id: 'salsa_sazon', label: 'Salsa La Sazón' },
  { id: 'bbq', label: 'Barbacoa' },
  { id: 'mostaza', label: 'Mostaza / ketchup' },
  { id: 'cheddar', label: 'Cheddar' },
  { id: 'panceta', label: 'Panceta' },
  { id: 'huevo', label: 'Huevo' },
  { id: 'lechuga', label: 'Lechuga' },
  { id: 'tomate', label: 'Tomate' },
  { id: 'cebolla', label: 'Cebolla' },
  { id: 'cebolla_morada', label: 'Cebolla morada' },
  { id: 'cebolla_caramelizada', label: 'Cebolla caramelizada' },
  { id: 'cebolla_pluma', label: 'Cebolla en pluma' },
  { id: 'crispy', label: 'Crispy' },
  { id: 'aros', label: 'Aros' },
  { id: 'pepinos', label: 'Pepinos' },
  { id: 'pepperoni', label: 'Pepperoni' },
  { id: 'jamon', label: 'Jamón' },
  { id: 'morrones', label: 'Morrones' },
  { id: 'cherry', label: 'Tomate cherry' },
  { id: 'azul', label: 'Queso azul' },
  { id: 'parmesano', label: 'Parmesano' },
  { id: 'muzza', label: 'Muzzarella' },
  { id: 'nueces', label: 'Nueces' },
  { id: 'albahaca', label: 'Albahaca' },
  { id: 'oliva', label: 'Aceite de oliva' },
  { id: 'salsa_tomate', label: 'Salsa de tomate' },
]

export type ModLinea = {
  insumo_id: string
  nombre: string
  /** Quitar de la receta base, o agregar encima. */
  accion: 'quitar' | 'agregar'
  cobrar: boolean
  precio: number
  capa?: CapaVisual
}

export function precioMods(mods: ModLinea[]): number {
  return mods.reduce((a, m) => a + (m.accion === 'agregar' && m.cobrar ? m.precio : 0), 0)
}

export function resumenMods(mods: ModLinea[]): string {
  if (!mods.length) return ''
  const partes: string[] = []
  for (const m of mods) {
    if (m.accion === 'quitar') partes.push(`sin ${m.nombre.toLowerCase()}`)
    else if (m.cobrar) partes.push(`+${m.nombre.toLowerCase()}`)
    else partes.push(`+${m.nombre.toLowerCase()} (gratis)`)
  }
  return partes.join(' · ')
}

/** Ítem de una promo: un producto del menú con su tamaño y cantidad. */
export type PromoItem = {
  producto_id: string
  tamano: 'simple' | 'doble' | 'triple'
  cantidad: number
}

/** "Clásica doble" / "Papas ×2" */
export function labelPromoItem(nombre: string, it: Pick<PromoItem, 'tamano' | 'cantidad'>) {
  const t = it.tamano !== 'simple' ? ` ${it.tamano}` : ''
  const c = it.cantidad > 1 ? ` ×${it.cantidad}` : ''
  return `${nombre}${t}${c}`
}
