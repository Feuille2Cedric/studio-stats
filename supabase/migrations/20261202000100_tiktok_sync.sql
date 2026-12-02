create table public.studio_tiktok_accounts (
  open_id text primary key,
  username text not null,
  access_token text not null,
  refresh_token text not null,
  expires_at timestamptz not null,
  last_error text,
  locked_until timestamptz not null default '-infinity'
);

create table public.studio_tiktok_states (
  digest text primary key,
  username text not null,
  expires_at timestamptz not null
);

create table public.studio_tiktok_snapshots (
  open_id text not null references public.studio_tiktok_accounts(open_id),
  day date not null,
  records jsonb not null,
  primary key (open_id, day)
);

alter table public.studio_tiktok_accounts enable row level security;
alter table public.studio_tiktok_states enable row level security;
alter table public.studio_tiktok_snapshots enable row level security;
revoke all on public.studio_tiktok_accounts, public.studio_tiktok_states, public.studio_tiktok_snapshots from anon, authenticated;
grant select, insert, update, delete on public.studio_tiktok_accounts, public.studio_tiktok_states, public.studio_tiktok_snapshots to service_role;
