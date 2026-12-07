import 'server-only'
import { q, q1 } from '@/lib/db'

export type ResumenCaja = {
  por_medio: Record<string, { ventas: number; total: number }>
  ventas: number
  total: number
  efectivo_ventas: number
  ingresos: number
  egresos: number
  canceladas: number
  pendientes: number
  efectivo_esperado: number
}

export type Caja = {
  id: string
  numero: number
  abierta_en: string
  abierta_por_nombre: string | null
  fondo_inicial: number
  cerrada_en: string | null
  cerrada_por_nombre: string | null
  efectivo_esperado: number | null
  efectivo_contado: number | null
  diferencia: number | null
  resumen: ResumenCaja | null
  notas: string | null
}

export type MovimientoCaja = {
  id: string
  tipo: 'ingreso' | 'egreso'
  monto: number
  motivo: string
  creado_en: string
  usuario_nombre: string | null
}

const SELECT_CAJA = `
  select c.id, c.numero, c.abierta_en, ua.nombre as abierta_por_nombre, c.fondo_inicial,
         c.cerrada_en, uc.nombre as cerrada_por_nombre, c.efectivo_esperado, c.efectivo_contado,
         c.diferencia, c.resumen, c.notas
    from cajas c
    left join usuarios ua on ua.id = c.abierta_por
    left join usuarios uc on uc.id = c.cerrada_por`

export async function cajaAbierta(): Promise<Caja | null> {
  return q1<Caja>(`${SELECT_CAJA} where c.cerrada_en is null`)
}

export async function getCaja(id: string): Promise<Caja | null> {
  return q1<Caja>(`${SELECT_CAJA} where c.id = $1`, [id])
}

export async function resumenCaja(id: string): Promise<ResumenCaja> {
  const r = await q1<{ r: ResumenCaja }>(`select resumen_caja($1) as r`, [id])
  return r!.r
}

export async function movimientosCaja(id: string): Promise<MovimientoCaja[]> {
  return q<MovimientoCaja>(
    `select m.id, m.tipo, m.monto, m.motivo, m.creado_en, u.nombre as usuario_nombre
       from caja_movimientos m left join usuarios u on u.id = m.usuario
      where m.caja_id = $1 order by m.creado_en`,
    [id],
  )
}

export async function cajasCerradas(limite = 15): Promise<Caja[]> {
  return q<Caja>(`${SELECT_CAJA} where c.cerrada_en is not null order by c.cerrada_en desc limit $1`, [limite])
}
