create table public.studio_shared_account (
  slot boolean primary key default true check (slot),
  user_id uuid not null
);

alter table public.studio_shared_account enable row level security;
revoke all on public.studio_shared_account from public, anon, authenticated;
grant select, insert on public.studio_shared_account to service_role;
