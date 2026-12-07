import Link from 'next/link'
import { notFound } from 'next/navigation'
import { labelCategoria, TAMANOS, type Tamano } from '@/lib/catalogo'
import { getProductoMenu, itemsPromo, listarAgregados, listarInsumosMenu, listarProductosMenu, recetaDeProducto } from '@/lib/datos/menu'
import HamburguesaArmada from '@/components/HamburguesaArmada'
import EditorPromo from '@/components/EditorPromo'

export const dynamic = 'force-dynamic'

const SIN_RECETA = new Set(['bebida', 'acompanamiento', 'postre'])

export default async function RecetaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tamano?: string; editar?: string; aviso?: string; error?: string }>
}) {
  const { id } = await params
  const sp = await searchParams
  const tamano = (TAMANOS as readonly string[]).includes(sp.tamano ?? '') ? sp.tamano as Tamano : undefined
  const producto = await getProductoMenu(id)
  if (!producto) notFound()

  const todos = await listarProductosMenu()
  const hermanos = todos
    .filter(p => p.categoria === producto.categoria && p.id !== producto.id && p.activo)
    .slice(0, 8)

  if (producto.categoria === 'promo') {
    const itemsInicial = await itemsPromo(id)
    const catalogo = todos.map(p => ({
      id: p.id,
      categoria: p.categoria,
      nombre: p.nombre,
      descripcion: p.descripcion,
      precio_simple: p.precio_simple,
      precio_doble: p.precio_doble,
      precio_triple: p.precio_triple,
      activo: p.activo,
      costo_simple: p.costo_simple,
      costo_doble: p.costo_doble,
      costo_triple: p.costo_triple,
      insumos_en_receta: p.insumos_en_receta,
      vendidas_30d: p.vendidas_30d,
    }))
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link href="/menu" className="text-xs link">← Menú y recetas</Link>
            <h1 className="h1 mt-1">{producto.nombre}</h1>
            <p className="sub mt-1">
              {labelCategoria(producto.categoria)}
              {producto.descripcion ? ` · ${producto.descripcion}` : ''}
            </p>
          </div>
          {!producto.activo && <span className="chip chip-neutral">Desactivado</span>}
        </div>

        <EditorPromo
          promo={catalogo.find(p => p.id === producto.id)!}
          itemsInicial={itemsInicial}
          catalogo={catalogo}
        />

        {hermanos.length > 0 && (
          <div>
            <p className="eyebrow mb-2">Otras promos</p>
            <div className="flex flex-wrap gap-2">
              {hermanos.map(p => (
                <Link key={p.id} href={`/menu/${p.id}`} className="chip chip-neutral hover:border-[var(--gold)]/40 transition-colors">
                  {p.nombre}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  if (SIN_RECETA.has(producto.categoria)) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link href="/menu" className="text-xs link">← Menú y recetas</Link>
            <h1 className="h1 mt-1">{producto.nombre}</h1>
            <p className="sub mt-1">
              {labelCategoria(producto.categoria)}
              {producto.descripcion ? ` · ${producto.descripcion}` : ''}
            </p>
          </div>
          {!producto.activo && <span className="chip chip-neutral">Desactivado</span>}
        </div>
        <div className="card px-6 py-10 text-center sub">
          Este producto no lleva receta de cocina: se vende tal cual, sin descontar insumos por capas.
        </div>
        {hermanos.length > 0 && (
          <div>
            <p className="eyebrow mb-2">Otras {labelCategoria(producto.categoria).toLowerCase()}</p>
            <div className="flex flex-wrap gap-2">
              {hermanos.map(p => (
                <Link key={p.id} href={`/menu/${p.id}`} className="chip chip-neutral hover:border-[var(--gold)]/40 transition-colors">
                  {p.nombre}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  const [receta, insumos, extras] = await Promise.all([
    recetaDeProducto(id),
    listarInsumosMenu(),
    listarAgregados(producto.categoria === 'pizzita' ? 'pizzita' : 'hamburguesa'),
  ])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/menu" className="text-xs link">← Menú y recetas</Link>
          <h1 className="h1 mt-1">{producto.nombre}</h1>
          <p className="sub mt-1">
            {labelCategoria(producto.categoria)}
            {producto.descripcion ? ` · ${producto.descripcion}` : ''}
          </p>
        </div>
        {!producto.activo && <span className="chip chip-neutral">Desactivado</span>}
      </div>

      {receta.length === 0 && sp.editar !== '1' ? (
        <div className="card px-6 py-10 text-center space-y-3">
          <p className="sub">Todavía no hay receta cargada para este producto.</p>
          <Link href={`/menu/${producto.id}?editar=1`} className="btn btn-primary">Cargar receta</Link>
        </div>
      ) : (
        <HamburguesaArmada
          producto={producto}
          receta={receta}
          insumos={insumos}
          extras={extras}
          tamanoInicial={tamano}
          editandoInicial={sp.editar === '1'}
          avisoInicial={sp.aviso}
          errorInicial={sp.error}
        />
      )}

      {hermanos.length > 0 && (
        <div>
          <p className="eyebrow mb-2">Otras {labelCategoria(producto.categoria).toLowerCase()}</p>
          <div className="flex flex-wrap gap-2">
            {hermanos.map(p => (
              <Link key={p.id} href={`/menu/${p.id}`} className="chip chip-neutral hover:border-[var(--gold)]/40 transition-colors">
                {p.nombre}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
