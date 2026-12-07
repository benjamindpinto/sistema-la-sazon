-- ============================================================================
-- Sólo para la base LOCAL (supabase start / supabase db reset). No va a producción.
-- ============================================================================

-- Usuario de prueba del panel: demo / lasazon2026
insert into usuarios (usuario, nombre, password_hash)
values ('demo', 'Demo', '$2b$10$AXZAvaXNXw/noGJPDJSD9uadNVqUtpk5Nb3PNXdeHtRPixREVCUNS')
on conflict (usuario) do nothing;

-- Usuarios de prueba por rol (misma contraseña local): cajero y cocina
insert into usuarios (usuario, nombre, password_hash, rol)
values ('cajero', 'Caja Demo', '$2b$10$AXZAvaXNXw/noGJPDJSD9uadNVqUtpk5Nb3PNXdeHtRPixREVCUNS', 'cajero'),
       ('cocina', 'Cocina Demo', '$2b$10$AXZAvaXNXw/noGJPDJSD9uadNVqUtpk5Nb3PNXdeHtRPixREVCUNS', 'cocina')
on conflict (usuario) do nothing;

-- Contraseña local del rol del panel (en producción se define a mano, nunca acá).
alter role app_lasazon with password 'app_lasazon_local';
