import 'server-only'
import type { InsumoFila } from '@/components/TablaStock'
import { q, q1 } from '@/lib/db'

const SELECT_INSUMOS = `
  select i.id, i.nombre, i.categoria, i.unidad, i.unidad_compra, i.equivalencia,
         i.stock_actual, i.stock_minimo, i.costo_unitario, i.activo, i.notas,
         coalesce((
           select sum(-m.cantidad) / 30.0
             from movimientos_stock m
            where m.insumo_id = i.id and m.tipo = 'venta'
              and m.creado_en >= now() - interval '30 days'
         ), 0) as consumo_diario,
         coalesce(cam.en_camino, 0) as en_camino,
         cam.de as en_camino_de,
         barato.nombre as mejor_proveedor,
         barato.proveedor_id as mejor_proveedor_id,
         barato.precio as mejor_precio,
         coalesce((select count(distinct producto_id) from receta_items r where r.insumo_id = i.id), 0) as usos
    from insumos i
    left join lateral (
      select sum(ci.cantidad_pedida * i.equivalencia) as en_camino,
             string_agg(distinct pr.nombre, ', ') as de
        from compra_items ci
        join compras c on c.id = ci.compra_id and c.estado = 'pedida'
        join proveedores pr on pr.id = c.proveedor_id
       where ci.insumo_id = i.id
    ) cam on true
    left join lateral (
      select v.proveedor_id, pr.nombre, v.precio
        from (
          select distinct on (pp.proveedor_id) pp.proveedor_id, pp.precio
            from precios_proveedor pp
           where pp.insumo_id = i.id
           order by pp.proveedor_id, pp.fecha desc, pp.creado_en desc
        ) v
        join proveedores pr on pr.id = v.proveedor_id and pr.activo
       order by v.precio asc
       limit 1
    ) barato on true
`

export async function listarInsumos(): Promise<InsumoFila[]> {
  return q<InsumoFila>(`${SELECT_INSUMOS} order by i.categoria, i.nombre`)
}

export async function getInsumo(id: string): Promise<InsumoFila | null> {
  return q1<InsumoFila>(`${SELECT_INSUMOS} where i.id = $1`, [id])
}

export async function getUsosInsumo(insumoId: string) {
  return q<{
    producto_id: string
    nombre: string
    categoria: string
    cant_simple: number
    cant_doble: number
    cant_triple: number
    precio_doble: number | null
    precio_triple: number | null
    activo: boolean
  }>(
    `select p.id as producto_id, p.nombre, p.categoria, p.activo,
            p.precio_doble, p.precio_triple,
            sum(r.cant_simple) as cant_simple,
            sum(r.cant_doble) as cant_doble,
            sum(r.cant_triple) as cant_triple
       from receta_items r
       join productos p on p.id = r.producto_id
      where r.insumo_id = $1
      group by p.id
      order by p.nombre`,
    [insumoId],
  )
}

export async function getPreciosInsumo(insumoId: string) {
  return q<{
    proveedor_id: string
    proveedor: string
    precio: number
    fecha: string
    origen: string
    anterior: number | null
    viejo: boolean
    demora_prometida_horas: number | null
  }>(
    `with ranked as (
       select pp.proveedor_id, pr.nombre as proveedor, pp.precio,
              pp.fecha::text as fecha, pp.origen, pr.demora_prometida_horas,
              row_number() over (partition by pp.proveedor_id order by pp.fecha desc, pp.creado_en desc) as n,
              lead(pp.precio) over (partition by pp.proveedor_id order by pp.fecha desc, pp.creado_en desc) as anterior
         from precios_proveedor pp
         join proveedores pr on pr.id = pp.proveedor_id
        where pp.insumo_id = $1
     )
     select proveedor_id, proveedor, precio, fecha, origen, anterior,
            (fecha::date < current_date - 30) as viejo,
            demora_prometida_horas
       from ranked
      where n = 1
      order by precio asc`,
    [insumoId],
  )
}

export async function getMovimientosInsumo(insumoId: string) {
  return q<{
    id: string
    tipo: string
    cantidad: number
    nota: string | null
    creado_en: string
    venta_numero: number | null
    compra_numero: number | null
    compra_id: string | null
  }>(
    `select m.id, m.tipo, m.cantidad, m.nota, m.creado_en,
            pe.numero as venta_numero, co.numero as compra_numero, m.compra_id
       from movimientos_stock m
       left join pedidos pe on pe.id = m.pedido_id
       left join compras co on co.id = m.compra_id
      where m.insumo_id = $1
      order by m.creado_en desc
      limit 80`,
    [insumoId],
  )
}

export async function listarMovimientos() {
  return q<{
    id: string
    tipo: string
    cantidad: number
    nota: string | null
    creado_en: string
    insumo: string
    insumo_id: string
    unidad: string
    compra_numero: number | null
  }>(
    `select m.id, m.tipo, m.cantidad, m.nota, m.creado_en,
            i.nombre as insumo, i.id as insumo_id, i.unidad,
            co.numero as compra_numero
       from movimientos_stock m
       join insumos i on i.id = m.insumo_id
       left join compras co on co.id = m.compra_id
      order by m.creado_en desc
      limit 60`,
  )
}

/** 14 valores, del más viejo al de hoy, en zona Argentina. */
export async function getConsumoSerieInsumo(insumoId: string): Promise<number[]> {
  const filas = await q<{ dia: string; consumo: number }>(
    `select to_char((m.creado_en at time zone 'America/Argentina/Buenos_Aires')::date, 'YYYY-MM-DD') as dia,
            sum(-m.cantidad) as consumo
       from movimientos_stock m
      where m.insumo_id = $1 and m.tipo = 'venta' and m.cantidad < 0
        and m.creado_en >= (now() at time zone 'America/Argentina/Buenos_Aires')::date - 13
      group by 1`,
    [insumoId],
  )
  const porDia = new Map(filas.map(f => [f.dia, Number(f.consumo)]))
  const out: number[] = []
  const hoy = new Date()
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' })
  for (let k = 13; k >= 0; k--) {
    const d = new Date(hoy.getTime() - k * 86400000)
    out.push(porDia.get(fmt.format(d)) ?? 0)
  }
  return out
}

export async function sugerirPedidoInsumo(insumoId: string) {
  const precios = await getPreciosInsumo(insumoId)
  const mejor = [...precios].sort((a, b) => a.precio - b.precio)[0]
  if (!mejor) return null
  return {
    proveedor_id: mejor.proveedor_id,
    proveedor: mejor.proveedor,
    precio: mejor.precio,
    viejo: mejor.viejo,
  }
}

export async function listarProduccion() {
  const lineas = await q<{
    id: string
    nombre: string
    categoria: string
    precio_simple: number
    precio_doble: number | null
    precio_triple: number | null
    insumo: string
    stock_actual: number
    cant_simple: number
    cant_doble: number
    cant_triple: number
  }>(
    `select p.id, p.nombre, p.categoria, p.precio_simple, p.precio_doble, p.precio_triple,
            i.nombre as insumo, i.stock_actual, r.cant_simple, r.cant_doble, r.cant_triple
       from receta_items r
       join productos p on p.id = r.producto_id and p.activo
       join insumos i on i.id = r.insumo_id
      where p.categoria in ('hamburguesa', 'pizzita')`,
  )
  const por = new Map<string, typeof lineas>()
  for (const l of lineas) {
    const arr = por.get(l.id) ?? []
    arr.push(l)
    por.set(l.id, arr)
  }
  const out: { id: string; nombre: string; categoria: string; tamano: string; posibles: number; limitante: string; precio: number }[] = []
  for (const grupo of por.values()) {
    const p = grupo[0]
    const tamanos: { tamano: string; precio: number | null; campo: 'cant_simple' | 'cant_doble' | 'cant_triple' }[] = [
      { tamano: 'simple', precio: p.precio_simple, campo: 'cant_simple' },
      { tamano: 'doble', precio: p.precio_doble, campo: 'cant_doble' },
      { tamano: 'triple', precio: p.precio_triple, campo: 'cant_triple' },
    ]
    for (const t of tamanos) {
      if (t.precio == null) continue
      let posibles = Infinity
      let limitante = '—'
      for (const l of grupo) {
        const cant = l[t.campo]
        if (cant <= 0) continue
        const n = Math.floor(l.stock_actual / cant)
        if (n < posibles) {
          posibles = n
          limitante = l.insumo
        }
      }
      if (!Number.isFinite(posibles)) continue
      out.push({ id: p.id, nombre: p.nombre, categoria: p.categoria, tamano: t.tamano, posibles, limitante, precio: t.precio })
    }
  }
  return out.sort((a, b) => a.posibles - b.posibles)
}
