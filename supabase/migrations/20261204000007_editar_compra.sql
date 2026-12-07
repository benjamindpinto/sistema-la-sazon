-- ============================================================================
-- Editar una compra ya cargada (corregir cantidades, precios, insumos o proveedor).
-- Si estaba recibida: deshace lo que sumó al stock y los precios que registró,
-- reemplaza los ítems y la vuelve a recibir con la misma fecha. Todo en una transacción.
-- No se puede editar una compra anulada.
-- p_items: [{"insumo_id": uuid, "cantidad": num, "precio": num}] en unidad de compra.
-- ============================================================================

create function editar_compra(p_compra_id uuid, p_proveedor uuid, p_items jsonb) returns void
language plpgsql set search_path = public as $$
declare
  v_compra compras;
  v_quitados uuid[];
  r record;
begin
  select * into v_compra from compras where id = p_compra_id for update;
  if not found then raise exception 'La compra no existe.'; end if;
  if v_compra.estado = 'cancelada' then raise exception 'La compra está anulada: no se puede editar.'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agregá al menos un insumo.';
  end if;

  -- insumos que estaban y dejan de estar (para recalcular su costo)
  select array_agg(ci.insumo_id) into v_quitados
    from compra_items ci
   where ci.compra_id = p_compra_id
     and ci.insumo_id not in (select (x->>'insumo_id')::uuid from jsonb_array_elements(p_items) x);

  if v_compra.estado = 'recibida' then
    -- el trigger de movimientos_stock descuenta el stock al borrar
    delete from movimientos_stock where compra_id = p_compra_id;
    delete from precios_proveedor where compra_id = p_compra_id;
    update compras set estado = 'pedida', recibida_en = null where id = p_compra_id;
  end if;

  delete from compra_items where compra_id = p_compra_id;
  insert into compra_items (compra_id, insumo_id, cantidad_pedida, precio_unitario)
  select p_compra_id, (x->>'insumo_id')::uuid, (x->>'cantidad')::numeric, (x->>'precio')::numeric
    from jsonb_array_elements(p_items) x;

  update compras
     set proveedor_id = p_proveedor,
         total = (select coalesce(sum(cantidad_pedida * precio_unitario), 0) from compra_items where compra_id = p_compra_id)
   where id = p_compra_id;

  if v_compra.estado = 'recibida' then
    perform recibir_compra(p_compra_id, v_compra.recibida_en);
  end if;

  -- costo de los insumos que se sacaron: vuelve al de su última compra recibida
  for r in select unnest(coalesce(v_quitados, '{}')) as insumo_id loop
    update insumos i
       set costo_unitario = coalesce((
             select m.costo_unitario from movimientos_stock m
              where m.insumo_id = r.insumo_id and m.tipo = 'compra' and m.costo_unitario is not null
              order by m.creado_en desc limit 1), i.costo_unitario)
     where i.id = r.insumo_id;
  end loop;
end $$;

revoke execute on function editar_compra(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function editar_compra(uuid, uuid, jsonb) to app_lasazon;
