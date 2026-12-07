'use server'

import { revalidatePath } from 'next/cache'
import { requireRol } from '@/lib/dal'
import { mensajeError, tx } from '@/lib/db'
import type { PoolClient } from 'pg'

/**
 * Borrado definitivo, sólo cuando no hay historial que se pierda.
 * Si algo ya se usó (ventas, compras, movimientos de stock), se rechaza con un mensaje
 * que sugiere desactivarlo: así los reportes y la caja de días anteriores no cambian.
 */

type Resultado = { ok?: true; error?: string }

class ConHistorial extends Error {}

async function contar(c: PoolClient, sql: string, id: string): Promise<number> {
  const r = await c.query(sql, [id])
  return Number(r.rows[0]?.n ?? 0)
}

async function borrar(fn: (c: PoolClient) => Promise<void>): Promise<Resultado> {
  try {
    await tx(fn)
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (e) {
    if (e instanceof ConHistorial) return { error: e.message }
    const code = (e as { code?: string }).code
    if (code === '23503') return { error: 'Tiene datos asociados y no se puede borrar. Desactivalo.' }
    return { error: mensajeError(e, 'No se pudo borrar.') }
  }
}

export async function eliminarProducto(id: string): Promise<Resultado> {
  await requireRol('dueno')
  return borrar(async c => {
    const ventas = await contar(c, `select count(*) as n from pedido_items where producto_id = $1`, id)
    if (ventas) throw new ConHistorial(`Ya se vendió ${ventas} ${ventas === 1 ? 'vez' : 'veces'}: desactivalo para sacarlo de la carta y la caja sin perder las ventas.`)
    if (await contar(c, `select count(*) as n from pedido_item_mods where componente_producto_id = $1`, id)) {
      throw new ConHistorial('Aparece en ventas de promos: desactivalo en vez de borrarlo.')
    }
    const promos = await c.query(
      `select string_agg(distinct p.nombre, ', ') as nombres from promo_items pi join productos p on p.id = pi.promo_id where pi.producto_id = $1`, [id])
    if (promos.rows[0]?.nombres) throw new ConHistorial(`Está dentro de la promo ${promos.rows[0].nombres}: sacalo de la promo primero.`)
    if (await contar(c, `select count(*) as n from cupones where producto_id = $1 and estado = 'disponible'`, id)) {
      throw new ConHistorial('Hay cupones vigentes que regalan este producto: anulalos o desactivá el producto.')
    }
    if (await contar(c, `select count(*) as n from fidelidad_config where premio_producto_id = $1`, id)) {
      throw new ConHistorial('Es el premio de fidelización: cambiá el premio primero.')
    }
    await c.query('delete from productos where id = $1', [id])
  })
}

export async function eliminarInsumo(id: string): Promise<Resultado> {
  await requireRol('dueno')
  return borrar(async c => {
    // Los movimientos se borrarían en cascada: sólo se permite si nunca se usó de verdad
    const movs = await contar(c, `select count(*) as n from movimientos_stock where insumo_id = $1 and tipo not in ('inicial', 'ajuste')`, id)
    if (movs) throw new ConHistorial('Tiene compras, ventas o mermas registradas: desactivalo para que no aparezca más sin perder el historial.')
    if (await contar(c, `select count(*) as n from compra_items where insumo_id = $1`, id)) {
      throw new ConHistorial('Figura en compras: desactivalo en vez de borrarlo.')
    }
    if (await contar(c, `select count(*) as n from pedido_item_mods where insumo_id = $1`, id)) {
      throw new ConHistorial('Se usó como extra en ventas: desactivalo en vez de borrarlo.')
    }
    const recetas = await c.query(
      `select string_agg(p.nombre, ', ' order by p.nombre) as nombres from receta_items r join productos p on p.id = r.producto_id where r.insumo_id = $1`, [id])
    if (recetas.rows[0]?.nombres) throw new ConHistorial(`Está en la receta de ${recetas.rows[0].nombres}: sacalo de esas recetas primero.`)
    // Agregados y precios de proveedores de este insumo se van con él (cascade)
    await c.query('delete from insumos where id = $1', [id])
  })
}

export async function eliminarProveedor(id: string): Promise<Resultado> {
  await requireRol('dueno')
  return borrar(async c => {
    const compras = await contar(c, `select count(*) as n from compras where proveedor_id = $1`, id)
    if (compras) throw new ConHistorial(`Tiene ${compras} ${compras === 1 ? 'compra' : 'compras'} cargadas: desactivalo para que no aparezca al comprar.`)
    await c.query('delete from proveedores where id = $1', [id])
  })
}

export async function eliminarAgregado(id: string): Promise<Resultado> {
  await requireRol('dueno')
  // Las ventas guardan el insumo y el precio cobrado, no el agregado: se puede borrar siempre.
  return borrar(async c => {
    await c.query('delete from agregados where id = $1', [id])
  })
}

export async function eliminarCliente(id: string): Promise<Resultado> {
  await requireRol('dueno')
  return borrar(async c => {
    const compras = await contar(c, `select count(*) as n from pedidos where cliente_id = $1`, id)
    if (compras) throw new ConHistorial(`Tiene ${compras} ${compras === 1 ? 'pedido' : 'pedidos'}: si lo borrás se pierde su historial y su progreso de fidelización. Editá sus datos en vez de borrarlo.`)
    // Sus cupones (sin usar, porque no tiene pedidos) se borran con él
    await c.query('delete from clientes where id = $1', [id])
  })
}
