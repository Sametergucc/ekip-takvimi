begin;

create schema calendar_private;
revoke all on schema calendar_private from public;
grant usage on schema calendar_private to authenticated;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  time_zone text not null default 'Europe/Istanbul'
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

create index team_members_user_idx on public.team_members (user_id, team_id);

create table public.team_invites (
  token_hash bytea primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  email text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create index team_invites_open_idx on public.team_invites (team_id, email)
  where consumed_at is null;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(user_id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  description text check (char_length(description) <= 5000),
  location text check (char_length(location) <= 300),
  starts_at timestamptz,
  ends_at timestamptz,
  start_date date,
  end_date date,
  all_day boolean generated always as (start_date is not null) stored,
  created_by uuid references public.profiles(user_id) on delete set null,
  updated_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0),
  constraint event_scope check (num_nonnulls(owner_id, team_id) = 1),
  constraint event_period check (
    (starts_at is not null and ends_at is not null and start_date is null and end_date is null
      and isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at)
    or
    (start_date is not null and end_date is not null and starts_at is null and ends_at is null
      and isfinite(start_date) and isfinite(end_date) and start_date < end_date)
  )
);

create index events_owner_timed_idx on public.events (owner_id, starts_at) where starts_at is not null;
create index events_team_timed_idx on public.events (team_id, starts_at) where starts_at is not null;
create index events_owner_all_day_idx on public.events (owner_id, start_date) where start_date is not null;
create index events_team_all_day_idx on public.events (team_id, start_date) where start_date is not null;
create index events_timed_range_idx on public.events using gist (tstzrange(starts_at, ends_at, '[)'))
  where starts_at is not null;
create index events_all_day_range_idx on public.events using gist (daterange(start_date, end_date, '[)'))
  where start_date is not null;

create function calendar_private.create_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger calendar_profile_on_signup
after insert on auth.users
for each row execute function calendar_private.create_profile();

insert into public.profiles (user_id) select id from auth.users on conflict do nothing;

create function calendar_private.my_team_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select team_id from public.team_members where user_id = (select auth.uid());
$$;

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
alter table public.events enable row level security;

create policy own_profile on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));

create policy own_teams on public.teams for select to authenticated
  using (id in (select calendar_private.my_team_ids()));

create policy own_memberships on public.team_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy visible_events on public.events for select to authenticated
  using (owner_id = (select auth.uid()) or team_id in (select calendar_private.my_team_ids()));

revoke all on public.profiles, public.teams, public.team_members, public.team_invites, public.events
  from public, anon, authenticated;
grant select on public.profiles, public.teams, public.team_members, public.events to authenticated;

revoke execute on function calendar_private.my_team_ids(), calendar_private.create_profile()
  from public, anon, authenticated;
grant execute on function calendar_private.my_team_ids() to authenticated;

commit;
