-- Automatically advance fully received non-shipping orders when a roaster PO is received.
CREATE OR REPLACE FUNCTION public.transition_purchase_order(p_purchase_order_id uuid, p_status purchase_order_status)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_current_status public.purchase_order_status;
  v_order_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication is required.';
  end if;

  if not public.has_any_role(array['coffee_bean']::public.app_role[]) then
    raise exception 'Only Coffee Beans can update purchase-order status.';
  end if;

  select status
  into v_current_status
  from public.purchase_orders
  where id = p_purchase_order_id
  for update;

  if not found then
    raise exception 'Purchase order not found.';
  end if;

  if p_status = 'submitted' then

    if v_current_status <> 'draft' then
      raise exception 'Only a draft purchase order can be submitted.';
    end if;

    update public.purchase_orders
    set status = 'submitted',
        updated_by = v_user_id
    where id = p_purchase_order_id;

    for v_order_id in
      select distinct oi.order_id
      from public.purchase_order_allocations a
      join public.purchase_order_items poi
        on poi.id = a.purchase_order_item_id
      join public.order_items oi
        on oi.id = a.order_item_id
      where poi.purchase_order_id = p_purchase_order_id
    loop
      perform public.recalculate_order_wholesaler_status(v_order_id, v_user_id);
    end loop;


  elsif p_status = 'received' then

    if v_current_status not in ('submitted','partially_received') then
      raise exception 'Only a submitted purchase order can be marked received.';
    end if;

    update public.purchase_order_items
    set quantity_received = quantity_ordered,
        updated_by = v_user_id
    where purchase_order_id = p_purchase_order_id;

    update public.purchase_order_manual_items
    set quantity_received = quantity_ordered,
        updated_by = v_user_id
    where purchase_order_id = p_purchase_order_id;

    with received_allocations as (
      select
        a.order_item_id,
        sum(a.quantity_allocated)::integer as qty
      from public.purchase_order_allocations a
      join public.purchase_order_items poi
        on poi.id = a.purchase_order_item_id
      where poi.purchase_order_id = p_purchase_order_id
      group by a.order_item_id
    )
    update public.order_items oi
    set
      quantity_received = least(
        oi.quantity,
        oi.quantity_received + ra.qty
      ),
      updated_by = v_user_id
    from received_allocations ra
    where oi.id = ra.order_item_id;

    update public.purchase_orders
    set status = 'received',
        updated_by = v_user_id
    where id = p_purchase_order_id;

    for v_order_id in
      select distinct oi.order_id
      from public.purchase_order_allocations a
      join public.purchase_order_items poi
        on poi.id = a.purchase_order_item_id
      join public.order_items oi
        on oi.id = a.order_item_id
      where poi.purchase_order_id = p_purchase_order_id
    loop
      perform public.recalculate_order_wholesaler_status(v_order_id, v_user_id);

      -- A completely received non-shipping order is ready for pickup/delivery.
      -- Preserve fulfilled, voided and shipping orders and require every item.
      update public.orders o
      set delivery_status = 'ready_for_pickup',
          updated_by = v_user_id
      where o.id = v_order_id
        and o.record_status = 'active'
      and o.delivery_status = 'not_ready'
      and o.fulfillment_method is distinct from 'shipping'
      and o.wholesaler_status = 'received'
      and exists (select 1 from public.order_items oi where oi.order_id = o.id and oi.quantity > 0)
      and not exists (
        select 1 from public.order_items oi
        where oi.order_id = o.id
          and coalesce(oi.quantity_received, 0) < oi.quantity
      );
    end loop;

  else
    raise exception 'Unsupported purchase-order status transition.';
  end if;
end;
$function$;

-- Reconcile already received orders without touching fulfillment in progress or completed.
update public.orders o
set delivery_status = 'ready_for_pickup'
where o.record_status = 'active'
      and o.delivery_status = 'not_ready'
      and o.fulfillment_method is distinct from 'shipping'
      and o.wholesaler_status = 'received'
      and exists (select 1 from public.order_items oi where oi.order_id = o.id and oi.quantity > 0)
      and not exists (
        select 1 from public.order_items oi
        where oi.order_id = o.id
          and coalesce(oi.quantity_received, 0) < oi.quantity
      );
