create table if not exists public.roaster_payments (
 purchase_order_id uuid primary key references public.purchase_orders(id),
 amount numeric(12,2) not null check(amount>0),
 payment_date date not null,
 payment_method text not null check(payment_method in ('paypal_debit_card','other')),
 reference text, notes text,
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
alter table public.roaster_payments enable row level security;
revoke all on public.roaster_payments from public,anon,authenticated;
grant select,insert on public.roaster_payments to service_role;
