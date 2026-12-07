-- ============================================================================
-- Tiempo real con Supabase Realtime (Broadcast desde la base).
--
-- Cada vez que cambia una tabla del panel, un trigger manda un aviso al canal
-- público "lasazon:cambios" con SÓLO el nombre de la tabla y la operación
-- (ej. {"tabla":"pedidos","op":"INSERT"}). Nunca viaja un dato del negocio.
-- El navegador, al recibir el aviso, vuelve a pedir los datos al servidor del
-- panel, que sigue exigiendo sesión y rol como siempre.
--
-- Por qué así y no postgres_changes: postgres_changes exige exponer las tablas
-- a la API pública de Supabase (con RLS para anon/authenticated). El panel no
-- usa Supabase Auth y la API pública no ve ninguna tabla: eso no se toca.
--
-- Si Realtime no está disponible (PGlite, Realtime caído), el aviso se descarta
-- sin afectar la operación que lo disparó.
-- ============================================================================

create or replace function public.avisar_cambio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object('tabla', tg_table_name, 'op', tg_op),
      'cambio',
      'lasazon:cambios',
      false
    );
  exception when others then
    null; -- un aviso perdido no puede tirar abajo una venta
  end;
  return null;
end;
$$;

revoke all on function public.avisar_cambio() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'pedidos', 'pedido_items', 'pedido_item_mods',
    'cajas', 'caja_movimientos',
    'productos', 'agregados', 'promo_items', 'receta_items',
    'insumos', 'movimientos_stock',
    'compras', 'compra_items', 'proveedores', 'precios_proveedor',
    'clientes', 'cupones', 'fidelidad_config',
    'config_local', 'usuarios'
  ] loop
    execute format('drop trigger if exists avisar_cambio on public.%I', t);
    -- Un aviso por sentencia (no por fila): una venta con 10 ítems manda 1 aviso por tabla.
    execute format(
      'create trigger avisar_cambio after insert or update or delete on public.%I
         for each statement execute function public.avisar_cambio()', t);
  end loop;
end $$;
