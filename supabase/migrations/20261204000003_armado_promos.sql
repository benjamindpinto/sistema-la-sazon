-- ============================================================================
-- Armado de cada producto dentro de una promo ("Dúo La Sazón": la primera sin
-- huevo, la segunda con panceta extra).
-- Un mod de promo dice a qué unidad de la promo pertenece (componente = 1, 2...)
-- y de qué producto y tamaño es, así el consumo no depende de cómo esté cargada
-- la promo hoy.
-- ============================================================================

alter table pedido_item_mods
  add column componente            smallint check (componente between 1 and 50),
  add column componente_producto_id uuid references productos(id) on delete restrict,
  add column componente_tamano     text check (componente_tamano in ('simple', 'doble', 'triple'));

alter table pedido_item_mods
  add constraint pedido_item_mods_componente_completo check (
    (componente is null) = (componente_producto_id is null)
    and (componente is null) = (componente_tamano is null)
  );

alter table pedido_item_mods drop constraint pedido_item_mods_pedido_item_id_insumo_id_accion_key;
create unique index pedido_item_mods_unico
  on pedido_item_mods (pedido_item_id, coalesce(componente, 0), insumo_id, accion);

-- Consumo de un ítem (por unidad):
--   receta del producto − lo que se sacó
-- + recetas de lo que incluye la promo − lo que se sacó de cada producto de la promo
-- + agregados
create or replace function consumo_item(p_item uuid) returns table (insumo_id uuid, cantidad numeric)
language sql stable set search_path = public as $$
  with it as (
    select producto_id, tamano from pedido_items where id = p_item
  ),
  receta as (
    select ri.insumo_id,
           case it.tamano when 'simple' then ri.cant_simple
                          when 'doble'  then ri.cant_doble
                          else ri.cant_triple end as cant
      from receta_items ri
      join it on it.producto_id = ri.producto_id
     where not exists (
       select 1 from pedido_item_mods m
        where m.pedido_item_id = p_item and m.componente is null
          and m.accion = 'quitar' and m.insumo_id = ri.insumo_id
     )
  ),
  promo as (
    select ri.insumo_id,
           px.cantidad * case px.tamano when 'simple' then ri.cant_simple
                                        when 'doble'  then ri.cant_doble
                                        else ri.cant_triple end as cant
      from it
      join promo_items px on px.promo_id = it.producto_id
      join receta_items ri on ri.producto_id = px.producto_id
  ),
  promo_quitado as (
    select ri.insumo_id,
           -case m.componente_tamano when 'simple' then ri.cant_simple
                                     when 'doble'  then ri.cant_doble
                                     else ri.cant_triple end as cant
      from pedido_item_mods m
      join receta_items ri on ri.producto_id = m.componente_producto_id and ri.insumo_id = m.insumo_id
     where m.pedido_item_id = p_item and m.componente is not null and m.accion = 'quitar'
  ),
  extras as (
    select m.insumo_id, m.cantidad as cant
      from pedido_item_mods m
     where m.pedido_item_id = p_item and m.accion = 'agregar'
  )
  select x.insumo_id, greatest(sum(x.cant), 0)
    from (
      select * from receta
      union all select * from promo
      union all select * from promo_quitado
      union all select * from extras
    ) x
   group by x.insumo_id
$$;
