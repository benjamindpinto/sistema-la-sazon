-- ============================================================================
-- Secciones del panel que el dueño puede apagar desde Configuración
-- (ej. si el local no usa la pantalla de cocina). Apagada = queda en gris en el
-- menú y al entrar se muestra un aviso. No borra datos ni frena las ventas.
-- Dashboard, Ventas, Menú, Configuración y Usuarios no se pueden apagar.
-- ============================================================================

alter table config_local
  add column secciones_off text[] not null default '{}'
    check (secciones_off <@ array['reportes', 'caja', 'cocina', 'stock', 'compras', 'proveedores', 'clientes', 'fidelizacion']::text[]);
