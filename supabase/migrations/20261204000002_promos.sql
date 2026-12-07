-- ============================================================================
-- Promos: un producto de categoría "promo" con un precio propio y una lista de
-- productos del menú que incluye. Al venderla, el stock y el costo salen de las
-- recetas de esos productos.
-- ============================================================================

create table promo_items (
  id          uuid primary key default gen_random_uuid(),
  promo_id    uuid not null references productos(id) on delete cascade,
  producto_id uuid not null references productos(id) on delete restrict,
  tamano      text not null default 'simple' check (tamano in ('simple', 'doble', 'triple')),
  cantidad    integer not null default 1 check (cantidad between 1 and 20),
  orden       integer not null default 0,
  check (promo_id <> producto_id)
);
create index promo_items_promo_idx on promo_items (promo_id, orden);

alter table promo_items enable row level security;
revoke all on promo_items from anon, authenticated;
grant select, insert, update, delete on promo_items to app_lasazon;
create policy panel_acceso_total on promo_items for all to app_lasazon using (true) with check (true);

-- Consumo de un ítem: receta (− lo que se sacó) + agregados + recetas de lo que incluye la promo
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
        where m.pedido_item_id = p_item and m.accion = 'quitar' and m.insumo_id = ri.insumo_id
     )
  ),
  extras as (
    select m.insumo_id, m.cantidad as cant
      from pedido_item_mods m
     where m.pedido_item_id = p_item and m.accion = 'agregar'
  ),
  promo as (
    select ri.insumo_id,
           px.cantidad * case px.tamano when 'simple' then ri.cant_simple
                                        when 'doble'  then ri.cant_doble
                                        else ri.cant_triple end as cant
      from it
      join promo_items px on px.promo_id = it.producto_id
      join receta_items ri on ri.producto_id = px.producto_id
  )
  select x.insumo_id, sum(x.cant)
    from (select * from receta union all select * from extras union all select * from promo) x
   group by x.insumo_id
$$;

-- Costo de receta: las promos suman el costo de lo que incluyen
create or replace view v_costo_receta with (security_invoker = true) as
with propio as (
  select
    p.id as producto_id,
    coalesce(sum(ri.cant_simple * i.costo_unitario), 0) as costo_simple,
    coalesce(sum(ri.cant_doble  * i.costo_unitario), 0) as costo_doble,
    coalesce(sum(ri.cant_triple * i.costo_unitario), 0) as costo_triple,
    count(ri.id)::int as insumos_en_receta
  from productos p
  left join receta_items ri on ri.producto_id = p.id
  left join insumos i on i.id = ri.insumo_id
  group by p.id
),
de_promo as (
  select px.promo_id as producto_id,
         sum(px.cantidad * case px.tamano when 'simple' then pr.costo_simple
                                          when 'doble'  then pr.costo_doble
                                          else pr.costo_triple end) as costo,
         sum(pr.insumos_en_receta)::int as insumos
    from promo_items px
    join propio pr on pr.producto_id = px.producto_id
   group by px.promo_id
)
select
  pr.producto_id,
  (pr.costo_simple + coalesce(dp.costo, 0))::numeric(12,2) as costo_simple,
  pr.costo_doble::numeric(12,2) as costo_doble,
  pr.costo_triple::numeric(12,2) as costo_triple,
  (pr.insumos_en_receta + coalesce(dp.insumos, 0))::int as insumos_en_receta
from propio pr
left join de_promo dp on dp.producto_id = pr.producto_id;
