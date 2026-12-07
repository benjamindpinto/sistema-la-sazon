-- ============================================================================
-- Datos del local editables desde el panel: nombre, WhatsApp, dirección,
-- cantidad de mesas y horarios de atención de la carta online.
-- Una sola fila (id = 1).
--
-- carta_modo:
--   'abierta' → la carta toma pedidos siempre (comportamiento anterior, por defecto)
--   'horario' → sólo dentro de los horarios cargados
--   'cerrada' → pausa manual (por ejemplo, cocina saturada o feriado)
--
-- horarios: { "0": [{"abre":"19:30","cierra":"00:30"}], ... } con 0 = domingo … 6 = sábado.
--   Si cierra <= abre el turno termina al día siguiente.
-- ============================================================================

create table config_local (
  id              smallint primary key default 1 check (id = 1),
  nombre          text not null default 'La Sazón' check (length(trim(nombre)) between 1 and 60),
  whatsapp        text check (whatsapp is null or whatsapp ~ '^[0-9]{10,15}$'),
  direccion       text check (direccion is null or length(direccion) <= 200),
  mesas           smallint not null default 12 check (mesas between 0 and 60),
  carta_modo      text not null default 'abierta' check (carta_modo in ('abierta', 'horario', 'cerrada')),
  horarios        jsonb not null default '{}'::jsonb check (jsonb_typeof(horarios) = 'object'),
  mensaje_cerrado text check (mensaje_cerrado is null or length(mensaje_cerrado) <= 200),
  actualizado_en  timestamptz not null default now()
);

insert into config_local (id) values (1);

alter table config_local enable row level security;
revoke all on config_local from anon, authenticated;
grant select, update on config_local to app_lasazon;
create policy panel_acceso_total on config_local for all to app_lasazon using (true) with check (true);

-- Las mesas ya no son fijas en 12: el tope real lo pone config_local.mesas (validado en la app).
alter table pedidos drop constraint pedidos_mesa_check;
alter table pedidos add constraint pedidos_mesa_check check (mesa is null or (mesa >= 1 and mesa <= 60));
