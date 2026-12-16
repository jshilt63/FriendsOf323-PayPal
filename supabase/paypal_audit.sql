create or replace function public.write_paypal_audit_log() returns trigger language plpgsql security definer set search_path='' as $$
declare o jsonb; n jsonb; k text; fields text[]; actor uuid;
begin
fields:=case tg_table_name
when 'paypal_checkouts' then array['id','environment','order_id','store_order_number','paypal_order_id','capture_id','amount','currency','fee_amount','refunded_amount','status','created_at','completed_at']
when 'paypal_refunds' then array['id','checkout_id','refund_id','amount','currency','created_by','created_at']
when 'paypal_webhook_events' then array['environment','event_id','event_type','received_at','processed_at']
when 'paypal_pack_transfers' then array['id','source','reference','amount','bank_offset_amount','paypal_amount','transfer_date','created_by','created_at']
when 'paypal_pack_transfer_lines' then array['id','transfer_id','scout_id','amount','transaction_id','notification_status','notification_sent_at']
when 'paypal_pack_deposit_allocations' then array['transfer_id','deposit_id','amount']
else null end;
if fields is null then raise exception 'Unsupported audit table'; end if;
if tg_op <> 'INSERT' then select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into o from jsonb_each(to_jsonb(old)) where key=any(fields); end if;
if tg_op <> 'DELETE' then select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) into n from jsonb_each(to_jsonb(new)) where key=any(fields); end if;
if tg_op='UPDATE' and o=n then return new; end if;
k:=coalesce(n->>'id',o->>'id',concat_ws(':',coalesce(n->>'environment',o->>'environment'),coalesce(n->>'event_id',o->>'event_id')));
if tg_table_name='paypal_pack_deposit_allocations' then k:=concat_ws(':',coalesce(n->>'transfer_id',o->>'transfer_id'),coalesce(n->>'deposit_id',o->>'deposit_id')); end if;
actor:=auth.uid();
if actor is null and tg_op='INSERT' and tg_table_name in ('paypal_refunds','paypal_pack_transfers') then actor:=(n->>'created_by')::uuid; end if;
if actor is null and tg_op='INSERT' and tg_table_name='paypal_pack_deposit_allocations' then select created_by into actor from public.paypal_pack_transfers where id=(n->>'transfer_id')::uuid; end if;
insert into public.audit_log(table_name,record_id,action,old_data,new_data,changed_by) values(tg_table_name,k,tg_op,o,n,actor);
return case when tg_op='DELETE' then old else new end;
end; $$;
revoke all on function public.write_paypal_audit_log() from public, anon, authenticated;
drop trigger if exists audit_paypal_checkouts on public.paypal_checkouts; create trigger audit_paypal_checkouts after insert or update or delete on public.paypal_checkouts for each row execute function public.write_paypal_audit_log();
drop trigger if exists audit_paypal_refunds on public.paypal_refunds; create trigger audit_paypal_refunds after insert or update or delete on public.paypal_refunds for each row execute function public.write_paypal_audit_log();
drop trigger if exists audit_paypal_webhook_events on public.paypal_webhook_events; create trigger audit_paypal_webhook_events after insert or update or delete on public.paypal_webhook_events for each row execute function public.write_paypal_audit_log();
drop trigger if exists audit_paypal_pack_transfers on public.paypal_pack_transfers; create trigger audit_paypal_pack_transfers after insert or update or delete on public.paypal_pack_transfers for each row execute function public.write_paypal_audit_log();
drop trigger if exists audit_paypal_pack_transfer_lines on public.paypal_pack_transfer_lines; create trigger audit_paypal_pack_transfer_lines after insert or update or delete on public.paypal_pack_transfer_lines for each row execute function public.write_paypal_audit_log();
drop trigger if exists audit_paypal_pack_deposit_allocations on public.paypal_pack_deposit_allocations; create trigger audit_paypal_pack_deposit_allocations after insert or update or delete on public.paypal_pack_deposit_allocations for each row execute function public.write_paypal_audit_log();
