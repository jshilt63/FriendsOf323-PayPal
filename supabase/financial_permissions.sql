-- Apply at cutover after verifying the sole owner's auth UUID.
alter table public.user_profiles add column if not exists financial_administrator boolean not null default false;
create table if not exists public.portal_system_owner (
 singleton boolean primary key default true check(singleton),
 user_id uuid not null unique references auth.users(id)
);
alter table public.portal_system_owner enable row level security;
revoke all on public.portal_system_owner from public,anon,authenticated;
grant select on public.portal_system_owner to service_role;
create table if not exists public.financial_permission_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null, target_id uuid not null,
 old_role text,new_role text,old_financial boolean,new_financial boolean,
 changed_at timestamptz not null default now()
);
alter table public.financial_permission_audit enable row level security;
revoke all on public.financial_permission_audit from public,anon,authenticated;
create or replace function public.protect_financial_permissions() returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid; actor uuid:=auth.uid(); protected_change boolean;
begin
 select user_id into owner_id from public.portal_system_owner where singleton;
 if tg_op='DELETE' then
  if old.id=owner_id or old.role::text='treasurer' or old.financial_administrator then raise exception 'Protected account cannot be deleted.'; end if;
  return old;
 end if;
 if tg_op='INSERT' then
  protected_change:=new.role::text='treasurer' or new.financial_administrator;
 else
  protected_change:=(old.role is distinct from new.role and (old.role::text='treasurer' or new.role::text='treasurer')) or old.financial_administrator is distinct from new.financial_administrator or ((old.id=owner_id or old.role::text='treasurer' or old.financial_administrator) and (old.is_active is distinct from new.is_active or old.id is distinct from new.id));
  if old.id=owner_id and (new.id is distinct from old.id or new.role is distinct from old.role or not new.is_active) then raise exception 'System Owner account is protected.';end if;
 end if;
 if protected_change then
  if owner_id is null or actor is distinct from owner_id then raise exception 'Only the System Owner may change financial permissions.';end if;
  insert into public.financial_permission_audit(actor_id,target_id,old_role,new_role,old_financial,new_financial) values(actor,new.id,case when tg_op='UPDATE' then old.role::text end,new.role::text,case when tg_op='UPDATE' then old.financial_administrator end,new.financial_administrator);
 end if;
 return new;
end $$;
revoke all on function public.protect_financial_permissions() from public,anon,authenticated;
drop trigger if exists protect_financial_permissions on public.user_profiles;
create trigger protect_financial_permissions before insert or update or delete on public.user_profiles for each row execute function public.protect_financial_permissions();
