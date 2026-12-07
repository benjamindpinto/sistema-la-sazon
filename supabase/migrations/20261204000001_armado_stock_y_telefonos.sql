-- ============================================================================
-- Armado en el stock y teléfonos normalizados.
--
-- 1. agregados.cantidad: cuánto del insumo lleva un agregado (ej. 2 fetas de panceta).
-- 2. pedido_item_mods: lo que se sacó o se agregó a cada ítem. Antes quedaba sólo
--    como texto en las notas y el stock no se enteraba.
-- 3. consumo_item(): receta del tamaño − lo que se sacó + los agregados. Lo usan el
--    stock y el costo de cada venta.
-- 4. normalizar_telefono(): todos los WhatsApp quedan como +549XXXXXXXXXX y se unen
--    los clientes que estaban duplicados por el formato.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Cantidad de cada agregado (por defecto, lo que suele llevar en las recetas)
-- ---------------------------------------------------------------------------
alter table agregados add column cantidad numeric(12,3) not null default 1 check (cantidad > 0);

update agregados a
   set cantidad = coalesce((
     select percentile_disc(0.5) within group (order by ri.cant_simple)
       from receta_items ri
      where ri.insumo_id = a.insumo_id and ri.cant_simple > 0
   ), 1);

-- ---------------------------------------------------------------------------
-- 2. Armado de cada ítem vendido
-- ---------------------------------------------------------------------------
create table pedido_item_mods (
  id             uuid primary key default gen_random_uuid(),
  pedido_item_id uuid not null references pedido_items(id) on delete cascade,
  insumo_id      uuid not null references insumos(id) on delete restrict,
  accion         text not null check (accion in ('quitar', 'agregar')),
  cantidad       numeric(12,3) not null default 0 check (cantidad >= 0), -- por unidad, sólo para 'agregar'
  cobrado        boolean not null default false,
  precio         numeric(12,2) not null default 0 check (precio >= 0),  -- por unidad, lo que se cobró
  unique (pedido_item_id, insumo_id, accion)
);
create index pedido_item_mods_item_idx on pedido_item_mods (pedido_item_id);

alter table pedido_item_mods enable row level security;
revoke all on pedido_item_mods from anon, authenticated;
grant select, insert, update, delete on pedido_item_mods to app_lasazon;
create policy panel_acceso_total on pedido_item_mods for all to app_lasazon using (true) with check (true);

-- ---------------------------------------------------------------------------
-- 3. Consumo real de un ítem (por unidad)
-- ---------------------------------------------------------------------------
create function consumo_item(p_item uuid) returns table (insumo_id uuid, cantidad numeric)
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
  )
  select x.insumo_id, sum(x.cant)
    from (select * from receta union all select * from extras) x
   group by x.insumo_id
$$;

create or replace function sincronizar_stock_pedido(p_pedido_id uuid) returns void language plpgsql set search_path = public as $$
declare
  v_estado text;
  v_fecha  timestamptz;
  r        record;
begin
  select estado, creado_en into v_estado, v_fecha from pedidos where id = p_pedido_id;

  for r in
    with objetivo as (
      select c.insumo_id, sum(pi.cantidad * c.cantidad) as consumo
      from pedido_items pi
      cross join lateral consumo_item(pi.id) c
      where pi.pedido_id = p_pedido_id
        and v_estado is not null and v_estado not in ('cancelado', 'pendiente')
      group by c.insumo_id
    ),
    actual as (
      select insumo_id, -sum(cantidad) as consumo
      from movimientos_stock
      where pedido_id = p_pedido_id
      group by insumo_id
    )
    select coalesce(o.insumo_id, a.insumo_id) as insumo_id,
           coalesce(o.consumo, 0) - coalesce(a.consumo, 0) as diferencia
    from objetivo o
    full join actual a on a.insumo_id = o.insumo_id
  loop
    if abs(r.diferencia) > 0.0005 then
      insert into movimientos_stock (insumo_id, tipo, cantidad, costo_unitario, pedido_id, creado_en)
      values (
        r.insumo_id,
        case when r.diferencia > 0 then 'venta' else 'cancelacion' end,
        -r.diferencia,
        (select costo_unitario from insumos where id = r.insumo_id),
        p_pedido_id,
        case when r.diferencia > 0 then least(coalesce(v_fecha, now()), now()) else now() end
      );
    end if;
  end loop;
end $$;

-- El costo de cada ítem incluye lo que se sacó y lo que se agregó
create or replace function procesar_pedido(p_pedido_id uuid) returns uuid language plpgsql set search_path = public as $$
begin
  update pedido_items pi
     set costo_unitario = coalesce((
           select sum(c.cantidad * i.costo_unitario)
             from consumo_item(pi.id) c
             join insumos i on i.id = c.insumo_id
         ), 0)
   where pi.pedido_id = p_pedido_id
     and pi.costo_unitario is null;

  perform sincronizar_stock_pedido(p_pedido_id);
  return evaluar_fidelidad(p_pedido_id);
end $$;

-- ---------------------------------------------------------------------------
-- 4. Teléfonos: formato único +549 + 10 dígitos (Argentina)
-- ---------------------------------------------------------------------------
create function normalizar_telefono(p text) returns text language plpgsql immutable set search_path = public as $$
declare
  d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if d = '' then return null; end if;
  if left(d, 2) = '00' then d := substr(d, 3); end if;
  if left(d, 3) = '549' and length(d) = 13 then d := substr(d, 4);
  elsif left(d, 2) = '54' and length(d) = 12 then d := substr(d, 3);
  elsif left(d, 1) = '0' then d := substr(d, 2);
  end if;
  -- celular escrito con el 15 (0381 15 5123456)
  if length(d) = 12 then
    if substr(d, 3, 2) = '15' then d := substr(d, 1, 2) || substr(d, 5);
    elsif substr(d, 4, 2) = '15' then d := substr(d, 1, 3) || substr(d, 6);
    elsif substr(d, 5, 2) = '15' then d := substr(d, 1, 4) || substr(d, 7);
    end if;
  end if;
  if length(d) = 10 then return '+549' || d; end if;
  return '+' || d;
end $$;

-- Une los clientes duplicados (queda el más antiguo, con sus ventas y cupones)
do $$
declare
  g    record;
  keep uuid;
  resto uuid[];
begin
  for g in
    select normalizar_telefono(telefono) as tel, array_agg(id order by creado_en) as ids
      from clientes
     group by 1
    having count(*) > 1
  loop
    keep := g.ids[1];
    resto := g.ids[2:];
    update clientes k set
      nombre = coalesce(k.nombre, (select c.nombre from clientes c where c.id = any(resto) and c.nombre is not null limit 1)),
      direccion_default = coalesce(k.direccion_default, (select c.direccion_default from clientes c where c.id = any(resto) and c.direccion_default is not null limit 1)),
      notas = coalesce(k.notas, (select c.notas from clientes c where c.id = any(resto) and c.notas is not null limit 1))
     where k.id = keep;
    update pedidos set cliente_id = keep where cliente_id = any(resto);
    update cupones set cliente_id = keep where cliente_id = any(resto);
    delete from clientes where id = any(resto);
  end loop;

  update clientes set telefono = normalizar_telefono(telefono)
   where telefono is distinct from normalizar_telefono(telefono);
end $$;

-- Las funciones nuevas sólo las usa el panel
revoke execute on function consumo_item(uuid), normalizar_telefono(text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function consumo_item(uuid), normalizar_telefono(text) from anon, authenticated';
  end if;
end $$;
grant execute on function consumo_item(uuid), normalizar_telefono(text) to app_lasazon;
