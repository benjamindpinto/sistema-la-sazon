-- ============================================================================
-- Roles de usuario del panel.
--   dueno  → todo
--   cajero → ventas, caja, clientes y pantalla de cocina (no ve costos, compras ni configuración)
--   cocina → sólo la pantalla de cocina
-- sesion_version se incrementa al cambiar rol, contraseña o desactivar: invalida las sesiones abiertas.
-- Los usuarios que ya existían quedan como dueño (nada cambia para ellos).
-- ============================================================================

alter table usuarios
  add column rol            text not null default 'dueno' check (rol in ('dueno', 'cajero', 'cocina')),
  add column activo         boolean not null default true,
  add column sesion_version integer not null default 1;

-- El panel necesita poder dar de alta y editar usuarios (el login ya los leía).
grant select, insert, update on usuarios to app_lasazon;
