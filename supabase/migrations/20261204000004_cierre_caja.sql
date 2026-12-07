-- ============================================================================
-- Caja diaria: apertura con fondo, ingresos/egresos de efectivo y cierre con
-- arqueo (efectivo contado contra el esperado).
-- Las ventas no se atan a la caja: se toman por horario (entre apertura y cierre),
-- así una venta cargada sin caja abierta no se pierde.
-- ============================================================================

create table cajas (
  id                uuid primary key default gen_random_uuid(),
  numero            bigint generated always as identity,
  abierta_en        timestamptz not null default now(),
  abierta_por       uuid references usuarios(id) on delete set null,
  fondo_inicial     numeric(12,2) not null default 0 check (fondo_inicial >= 0),
  cerrada_en        timestamptz,
  cerrada_por       uuid references usuarios(id) on delete set null,
  -- foto del cierre (no cambia si después se corrige una venta)
  efectivo_esperado numeric(12,2),
  efectivo_contado  numeric(12,2) check (efectivo_contado >= 0),
  diferencia        numeric(12,2),
  resumen           jsonb,
  notas             text,
  check ((cerrada_en is null) = (efectivo_contado is null))
);
-- una sola caja abierta a la vez
create unique index cajas_una_abierta on cajas ((true)) where cerrada_en is null;
create index cajas_abierta_idx on cajas (abierta_en desc);

create table caja_movimientos (
  id        uuid primary key default gen_random_uuid(),
  caja_id   uuid not null references cajas(id) on delete cascade,
  tipo      text not null check (tipo in ('ingreso', 'egreso')),
  monto     numeric(12,2) not null check (monto > 0),
  motivo    text not null check (length(trim(motivo)) > 0),
  usuario   uuid references usuarios(id) on delete set null,
  creado_en timestamptz not null default now()
);
create index caja_movimientos_caja_idx on caja_movimientos (caja_id, creado_en);

alter table cajas enable row level security;
alter table caja_movimientos enable row level security;
revoke all on cajas, caja_movimientos from anon, authenticated;
grant select, insert, update on cajas to app_lasazon;
grant select, insert, delete on caja_movimientos to app_lasazon;
create policy panel_acceso_total on cajas for all to app_lasazon using (true) with check (true);
create policy panel_acceso_total on caja_movimientos for all to app_lasazon using (true) with check (true);

-- Totales de una caja hasta p_hasta: ventas por medio de pago, movimientos y efectivo esperado.
-- Cuenta como venta todo lo que no está cancelado ni esperando confirmación.
create function resumen_caja(p_caja uuid, p_hasta timestamptz default now()) returns jsonb
language sql stable set search_path = public as $$
  with c as (
    select * from cajas where id = p_caja
  ),
  v as (
    select p.medio_pago, count(*)::int as ventas, coalesce(sum(p.total), 0) as total
      from pedidos p, c
     where p.creado_en >= c.abierta_en
       and p.creado_en < coalesce(c.cerrada_en, p_hasta)
       and p.estado not in ('cancelado', 'pendiente')
     group by p.medio_pago
  ),
  m as (
    select coalesce(sum(monto) filter (where tipo = 'ingreso'), 0) as ingresos,
           coalesce(sum(monto) filter (where tipo = 'egreso'), 0) as egresos
      from caja_movimientos where caja_id = p_caja
  ),
  x as (
    select
      (select count(*)::int from pedidos p, c
        where p.creado_en >= c.abierta_en and p.creado_en < coalesce(c.cerrada_en, p_hasta)
          and p.estado = 'cancelado') as canceladas,
      (select count(*)::int from pedidos p, c
        where p.creado_en >= c.abierta_en and p.creado_en < coalesce(c.cerrada_en, p_hasta)
          and p.estado = 'pendiente') as pendientes
  )
  select jsonb_build_object(
    'por_medio', coalesce((select jsonb_object_agg(medio_pago, jsonb_build_object('ventas', ventas, 'total', total)) from v), '{}'::jsonb),
    'ventas', coalesce((select sum(ventas) from v), 0),
    'total', coalesce((select sum(total) from v), 0),
    'efectivo_ventas', coalesce((select total from v where medio_pago = 'efectivo'), 0),
    'ingresos', m.ingresos,
    'egresos', m.egresos,
    'canceladas', x.canceladas,
    'pendientes', x.pendientes,
    'efectivo_esperado', c.fondo_inicial + coalesce((select total from v where medio_pago = 'efectivo'), 0) + m.ingresos - m.egresos
  )
  from c, m, x
$$;

-- Cierre: guarda la foto de los totales y la diferencia del arqueo, en una sola transacción.
create function cerrar_caja(p_caja uuid, p_contado numeric, p_usuario uuid, p_notas text default null)
returns cajas language plpgsql set search_path = public as $$
declare
  v_caja cajas;
  v_res  jsonb;
begin
  if p_contado is null or p_contado < 0 then
    raise exception 'Cargá el efectivo contado.';
  end if;
  select * into v_caja from cajas where id = p_caja for update;
  if not found then raise exception 'La caja no existe.'; end if;
  if v_caja.cerrada_en is not null then raise exception 'Esta caja ya está cerrada.'; end if;

  v_res := resumen_caja(p_caja, now());
  update cajas
     set cerrada_en = now(),
         cerrada_por = p_usuario,
         efectivo_esperado = (v_res->>'efectivo_esperado')::numeric,
         efectivo_contado = p_contado,
         diferencia = p_contado - (v_res->>'efectivo_esperado')::numeric,
         resumen = v_res,
         notas = nullif(trim(coalesce(p_notas, '')), '')
   where id = p_caja
  returning * into v_caja;
  return v_caja;
end $$;

revoke execute on function resumen_caja(uuid, timestamptz), cerrar_caja(uuid, numeric, uuid, text) from public, anon, authenticated;
grant execute on function resumen_caja(uuid, timestamptz), cerrar_caja(uuid, numeric, uuid, text) to app_lasazon;
