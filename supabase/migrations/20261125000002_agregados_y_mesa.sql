-- ============================================================================
-- Agregados del armado (hamburguesa / pizzita) y mesa del salón en los pedidos.
-- ============================================================================

-- Extras que se ofrecen al armar una hamburguesa o una pizza en la caja.
-- El insumo es el mismo del stock; acá está el precio de venta y cómo se dibuja.
create table agregados (
  id                 uuid primary key default gen_random_uuid(),
  insumo_id          uuid not null references insumos(id) on delete cascade,
  para               text not null check (para in ('hamburguesa', 'pizzita')),
  precio             numeric(12,2) not null default 0 check (precio >= 0),
  grupo              text not null check (grupo in ('aderezo', 'topping', 'extra')),
  capa               text not null,
  cobrar_por_defecto boolean not null default true,
  activo             boolean not null default true,
  unique (insumo_id, para)
);

-- Mesa desde la que se hizo el pedido (carta con QR). Null = mostrador / delivery.
alter table pedidos
  add column mesa integer check (mesa is null or (mesa >= 1 and mesa <= 12));

-- Misma regla que el resto: sólo el panel accede, la API pública no ve nada.
alter table agregados enable row level security;
revoke all on agregados from anon, authenticated;
grant select, insert, update, delete on agregados to app_lasazon;
create policy panel_acceso_total on agregados for all to app_lasazon using (true) with check (true);
