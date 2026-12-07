-- ============================================================================
-- Seguridad de la carta pública y reglas de pedidos pendientes.
--
-- 1. pedidos.origen: distingue lo que entra por la carta (sin login) de lo que
--    carga el panel. Sirve para limitar la cantidad de pedidos de la carta.
-- 2. Un pedido "pendiente" todavía no se preparó: no descuenta stock. El stock se
--    descuenta cuando pasa a cocina (o se registra directamente como entregado).
-- 3. La fidelización sólo cuenta ventas entregadas. Así un pedido falso de la
--    carta que nunca se confirma no suma para el premio.
-- 4. Intentos de login: para frenar la fuerza bruta.
-- ============================================================================

alter table pedidos
  add column origen text not null default 'panel' check (origen in ('panel', 'carta'));

update pedidos set origen = 'carta' where notas like 'Pedido desde carta%';

create index pedidos_carta_pendientes_idx on pedidos (creado_en desc)
  where origen = 'carta' and estado = 'pendiente';

-- ---------------------------------------------------------------------------
-- Stock: los pendientes no descuentan
-- ---------------------------------------------------------------------------
create or replace function sincronizar_stock_pedido(p_pedido_id uuid) returns void language plpgsql set search_path = public as $$
declare
  v_estado text;
  v_fecha  timestamptz;
  r        record;
begin
  select estado, creado_en into v_estado, v_fecha from pedidos where id = p_pedido_id;

  for r in
    with objetivo as (
      select ri.insumo_id,
             sum(pi.cantidad * case pi.tamano when 'simple' then ri.cant_simple
                                              when 'doble'  then ri.cant_doble
                                              else ri.cant_triple end) as consumo
      from pedido_items pi
      join receta_items ri on ri.producto_id = pi.producto_id
      where pi.pedido_id = p_pedido_id
        and v_estado is not null and v_estado not in ('cancelado', 'pendiente')
      group by ri.insumo_id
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

-- ---------------------------------------------------------------------------
-- Fidelización: sólo cuentan las ventas entregadas
-- ---------------------------------------------------------------------------
create or replace function evaluar_fidelidad(p_pedido_id uuid) returns uuid language plpgsql set search_path = public as $$
declare
  cfg       fidelidad_config%rowtype;
  v_cliente uuid;
  v_estado  text;
  v_fecha   timestamptz;
  v_desde   timestamptz;
  v_cuenta  integer;
  v_cupon   uuid;
  v_codigo  text;
begin
  select * into cfg from fidelidad_config where id = 1;
  if not found or not cfg.activo then return null; end if;

  select cliente_id, estado, creado_en into v_cliente, v_estado, v_fecha from pedidos where id = p_pedido_id;
  if v_cliente is null or v_estado <> 'entregado' then return null; end if;

  if exists (select 1 from cupones where pedido_origen_id = p_pedido_id and estado <> 'anulado') then
    return null;
  end if;

  select max(coalesce(po.creado_en, c.creado_en)) into v_desde
  from cupones c
  left join pedidos po on po.id = c.pedido_origen_id
  where c.cliente_id = v_cliente and c.origen = 'fidelidad' and c.estado <> 'anulado';

  select count(*) into v_cuenta
  from pedidos p
  where p.cliente_id = v_cliente
    and p.estado = 'entregado'
    and p.total > 0
    and p.total >= cfg.monto_minimo
    and p.creado_en <= v_fecha
    and (v_desde is null or p.creado_en > v_desde)
    and (cfg.ventana_dias is null or p.creado_en > v_fecha - make_interval(days => cfg.ventana_dias));

  if v_cuenta < cfg.compras_necesarias then return null; end if;

  loop
    v_codigo := 'SAZ-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from cupones where codigo = v_codigo);
  end loop;

  insert into cupones (codigo, cliente_id, origen, tipo, valor, producto_id, tamano,
                       pedido_origen_id, creado_en, vence_en, nota)
  values (
    v_codigo, v_cliente, 'fidelidad', cfg.premio_tipo,
    case when cfg.premio_tipo = 'producto' then null else cfg.premio_valor end,
    case when cfg.premio_tipo = 'producto' then cfg.premio_producto_id else null end,
    case when cfg.premio_tipo = 'producto' then cfg.premio_tamano else null end,
    p_pedido_id, v_fecha,
    case when cfg.vencimiento_dias is null then null else v_fecha + make_interval(days => cfg.vencimiento_dias) end,
    'Premio por ' || cfg.compras_necesarias || ' compras'
  )
  returning id into v_cupon;

  return v_cupon;
end $$;

create or replace view v_progreso_fidelidad with (security_invoker = true) as
with cfg as (
  select * from fidelidad_config where id = 1
),
ultimo as (
  select c.cliente_id, max(coalesce(po.creado_en, c.creado_en)) as desde
  from cupones c
  left join pedidos po on po.id = c.pedido_origen_id
  where c.origen = 'fidelidad' and c.estado <> 'anulado'
  group by c.cliente_id
)
select
  cl.id as cliente_id,
  (select count(*)
     from pedidos p
    where p.cliente_id = cl.id
      and p.estado = 'entregado'
      and p.total > 0
      and p.total >= cfg.monto_minimo
      and (u.desde is null or p.creado_en > u.desde)
      and (cfg.ventana_dias is null or p.creado_en > now() - make_interval(days => cfg.ventana_dias))
  )::int as compras_en_ciclo,
  cfg.compras_necesarias,
  cfg.activo as programa_activo
from clientes cl
cross join cfg
left join ultimo u on u.cliente_id = cl.id;

-- ---------------------------------------------------------------------------
-- Intentos de login (sólo se guardan los fallidos)
-- ---------------------------------------------------------------------------
create table login_intentos (
  id        bigint generated always as identity primary key,
  email     text not null,
  creado_en timestamptz not null default now()
);
create index login_intentos_email_idx on login_intentos (email, creado_en desc);

alter table login_intentos enable row level security;
revoke all on login_intentos from anon, authenticated;
grant select, insert, delete on login_intentos to app_lasazon;
grant usage, select on all sequences in schema public to app_lasazon;
create policy panel_acceso_total on login_intentos for all to app_lasazon using (true) with check (true);

-- Los pendientes que ya habían descontado stock lo devuelven
do $$
declare r record;
begin
  for r in select id from pedidos where estado = 'pendiente' loop
    perform sincronizar_stock_pedido(r.id);
  end loop;
end $$;
