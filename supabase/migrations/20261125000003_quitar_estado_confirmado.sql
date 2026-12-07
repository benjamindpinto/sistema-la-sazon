-- ============================================================================
-- Se elimina el estado "confirmado": era el mismo paso que "en preparación"
-- (pedido pago y en cocina). La cola queda en Pendiente → Cocina → Delivery.
-- ============================================================================

update pedidos set estado = 'en_preparacion' where estado = 'confirmado';

alter table pedidos drop constraint pedidos_estado_check;
alter table pedidos add constraint pedidos_estado_check
  check (estado in ('pendiente', 'en_preparacion', 'en_camino', 'entregado', 'cancelado'));
