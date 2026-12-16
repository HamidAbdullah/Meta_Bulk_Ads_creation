drop table if exists public.user_access_tokens cascade;
drop table if exists public.integration_connections cascade;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  id text primary key,
  email text not null,
  full_name text,
  role text default 'user',
  status text default 'active',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists public.auth_audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id text references public.profiles(id) on delete cascade,
  event_type text not null,
  ip_address text,
  user_agent text,
  metadata jsonb default '{}'::jsonb,
  created_at timestamptz default now()
);

create index if not exists auth_audit_logs_user_id_created_at_idx
  on public.auth_audit_logs(user_id, created_at desc);

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.auth_audit_logs enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
on public.profiles
for select
to authenticated
using (false);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
on public.profiles
for update
to authenticated
using (false)
with check (false);

drop policy if exists "Users can view own auth audit logs" on public.auth_audit_logs;
create policy "Users can view own auth audit logs"
on public.auth_audit_logs
for select
to authenticated
using (false);

revoke all on public.profiles from anon, authenticated;
revoke all on public.auth_audit_logs from anon, authenticated;

grant usage on schema public to anon, authenticated;

notify pgrst, 'reload schema';
