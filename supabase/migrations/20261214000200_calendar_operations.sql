begin;

create function calendar_private.actor()
returns uuid
language plpgsql stable set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
begin
  if actor_id is null then
    raise sqlstate 'PT401' using message = 'authentication_required';
  end if;
  return actor_id;
end;
$$;

create function calendar_private.lock_membership(p_team uuid, p_actor uuid)
returns void
language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.team_members where team_id = p_team and user_id = p_actor for key share;
  if not found then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;
end;
$$;

create function calendar_private.lock_admin_team(p_team uuid, p_actor uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  member_role text;
begin
  select role into member_role from public.team_members where team_id = p_team and user_id = p_actor;
  if member_role is null then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;
  if member_role <> 'admin' then
    raise sqlstate 'PT403' using message = 'forbidden';
  end if;
  perform 1 from public.teams where id = p_team for update;
end;
$$;

create function public.calendar_set_time_zone(p_time_zone text)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  result public.profiles;
begin
  if p_time_zone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise sqlstate 'PT400' using message = 'invalid_time_zone';
  end if;
  update public.profiles set time_zone = p_time_zone where user_id = actor_id returning * into result;
  return result;
end;
$$;

create function public.calendar_create_team(p_name text)
returns public.teams
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  result public.teams;
begin
  insert into public.teams (name) values (btrim(p_name)) returning * into result;
  insert into public.team_members (team_id, user_id, role) values (result.id, actor_id, 'admin');
  return result;
end;
$$;

create function public.calendar_team_members(p_team uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
begin
  if not exists (select 1 from public.team_members where team_id = p_team and user_id = actor_id) then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;

  return (
    select coalesce(jsonb_agg(
      jsonb_build_object('user_id', members.user_id, 'email', users.email, 'role', members.role)
      order by members.joined_at, members.user_id
    ), '[]'::jsonb)
    from public.team_members as members
    join auth.users as users on users.id = members.user_id
    where members.team_id = p_team
  );
end;
$$;

create function public.calendar_create_invite(p_team uuid, p_email text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  normalized_email text := lower(btrim(p_email));
  new_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  expiry timestamptz := clock_timestamp() + interval '7 days';
begin
  perform calendar_private.lock_admin_team(p_team, actor_id);
  if normalized_email is null or length(normalized_email) > 254
    or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise sqlstate 'PT400' using message = 'invalid_email';
  end if;

  if exists (
    select 1 from public.team_members as members
    join auth.users as users on users.id = members.user_id
    where members.team_id = p_team and lower(users.email) = normalized_email
  ) then
    raise sqlstate 'PT409' using message = 'already_member';
  end if;

  update public.team_invites set expires_at = clock_timestamp()
  where team_id = p_team and email = normalized_email and consumed_at is null and expires_at > clock_timestamp();

  insert into public.team_invites (token_hash, team_id, email, expires_at)
  values (sha256(convert_to(new_token, 'UTF8')), p_team, normalized_email, expiry);
  return jsonb_build_object('token', new_token, 'expires_at', expiry);
end;
$$;

create function public.calendar_accept_invite(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  actor_email text;
  invite_hash bytea;
  invite_team uuid;
  invitation public.team_invites;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise sqlstate 'PT400' using message = 'invalid_invite';
  end if;
  invite_hash := sha256(convert_to(p_token, 'UTF8'));
  select lower(users.email) into actor_email
  from auth.users as users
  where users.id = actor_id and users.email_confirmed_at is not null
  for share;
  if actor_email is null then
    raise sqlstate 'PT403' using message = 'email_unverified';
  end if;

  select team_id into invite_team from public.team_invites where token_hash = invite_hash;
  if not found then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;

  -- Lock team management before reading the invite again so a concurrent removal
  -- or replacement cannot leave a previously invalidated invite usable.
  perform 1 from public.teams where id = invite_team for update;
  select * into invitation from public.team_invites where token_hash = invite_hash for update;
  if not found then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;
  if invitation.email <> actor_email then
    raise sqlstate 'PT403' using message = 'invite_email_mismatch';
  end if;
  if invitation.consumed_at is not null then
    raise sqlstate 'PT409' using message = 'invite_used';
  end if;
  if invitation.expires_at <= clock_timestamp() then
    raise sqlstate 'PT410' using message = 'invite_expired';
  end if;

  insert into public.team_members (team_id, user_id, role)
    values (invitation.team_id, actor_id, 'member')
    on conflict (team_id, user_id) do nothing;
  update public.team_invites set consumed_at = clock_timestamp() where token_hash = invite_hash;
  return jsonb_build_object('team_id', invitation.team_id);
end;
$$;

create function public.calendar_remove_member(p_team uuid, p_member uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  member_role text;
  member_email text;
begin
  perform calendar_private.lock_admin_team(p_team, actor_id);
  select members.role, lower(users.email) into member_role, member_email
  from public.team_members as members
  join auth.users as users on users.id = members.user_id
  where members.team_id = p_team and members.user_id = p_member;
  if not found then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;
  if member_role = 'admin' then
    raise sqlstate 'PT409' using message = 'admin_cannot_be_removed';
  end if;
  delete from public.team_members where team_id = p_team and user_id = p_member;
  update public.team_invites set expires_at = clock_timestamp()
  where team_id = p_team and email = member_email and consumed_at is null and expires_at > clock_timestamp();
end;
$$;

create function public.calendar_list_events(
  p_from date, p_to date, p_from_instant timestamptz, p_to_instant timestamptz,
  p_view text, p_team uuid
)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
begin
  if p_from is null or p_to is null or p_from_instant is null or p_to_instant is null
    or not (isfinite(p_from) and isfinite(p_to) and isfinite(p_from_instant) and isfinite(p_to_instant))
    or p_from >= p_to or p_to - p_from > 93 or p_from_instant > p_to_instant
    or p_view is null or p_view not in ('all', 'personal', 'team')
    or (p_team is not null and p_view <> 'team') then
    raise sqlstate 'PT400' using message = 'invalid_range';
  end if;
  if p_team is not null and not exists (select 1 from public.teams where id = p_team) then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;

  return (
    select coalesce(jsonb_agg(
      to_jsonb(events) || jsonb_build_object('team_name', teams.name)
      order by coalesce(events.start_date::timestamp, events.starts_at at time zone 'UTC'), events.id
    ), '[]'::jsonb)
    from public.events
    left join public.teams on teams.id = events.team_id
    where (p_view <> 'personal' or events.owner_id = actor_id)
      and (p_view <> 'team' or events.team_id is not null)
      and (p_team is null or events.team_id = p_team)
      and (
        (events.start_date is not null and daterange(events.start_date, events.end_date, '[)') && daterange(p_from, p_to, '[)'))
        or
        (events.starts_at is not null and tstzrange(events.starts_at, events.ends_at, '[)') && tstzrange(p_from_instant, p_to_instant, '[)'))
      )
  );
end;
$$;

create function public.calendar_create_event(
  p_team uuid, p_title text, p_description text, p_location text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_start_date date, p_end_date date
)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  result public.events;
begin
  if p_team is not null then
    perform calendar_private.lock_membership(p_team, actor_id);
  end if;
  insert into public.events (
    owner_id, team_id, title, description, location, starts_at, ends_at, start_date, end_date, created_by, updated_by
  ) values (
    case when p_team is null then actor_id end, p_team, btrim(p_title), p_description, p_location,
    p_starts_at, p_ends_at, p_start_date, p_end_date, actor_id, actor_id
  ) returning * into result;
  return result;
end;
$$;

create function calendar_private.lock_event(p_event uuid, p_version integer, p_actor uuid)
returns void
language plpgsql set search_path = ''
as $$
declare
  event_team uuid;
  event_version integer;
begin
  select events.team_id, events.version into event_team, event_version
  from public.events
  where id = p_event and (owner_id = p_actor or team_id in (select calendar_private.my_team_ids()))
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;
  if event_team is not null then
    perform calendar_private.lock_membership(event_team, p_actor);
  end if;
  if event_version is distinct from p_version then
    raise sqlstate 'PT409' using message = 'event_version_conflict';
  end if;
end;
$$;

create function public.calendar_update_event(
  p_event uuid, p_version integer, p_title text, p_description text, p_location text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_start_date date, p_end_date date
)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  result public.events;
begin
  perform calendar_private.lock_event(p_event, p_version, actor_id);
  update public.events set
    title = btrim(p_title), description = p_description, location = p_location,
    starts_at = p_starts_at, ends_at = p_ends_at, start_date = p_start_date, end_date = p_end_date,
    updated_by = actor_id, updated_at = clock_timestamp(), version = version + 1
  where id = p_event returning * into result;
  return result;
end;
$$;

create function public.calendar_delete_event(p_event uuid, p_version integer)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform calendar_private.lock_event(p_event, p_version, calendar_private.actor());
  delete from public.events where id = p_event;
end;
$$;

revoke execute on function
  calendar_private.actor(),
  calendar_private.lock_membership(uuid, uuid),
  calendar_private.lock_admin_team(uuid, uuid),
  calendar_private.lock_event(uuid, integer, uuid)
from public, anon, authenticated;
grant execute on function calendar_private.actor() to authenticated;

revoke execute on function
  public.calendar_set_time_zone(text),
  public.calendar_create_team(text),
  public.calendar_team_members(uuid),
  public.calendar_create_invite(uuid, text),
  public.calendar_accept_invite(text),
  public.calendar_remove_member(uuid, uuid),
  public.calendar_list_events(date, date, timestamptz, timestamptz, text, uuid),
  public.calendar_create_event(uuid, text, text, text, timestamptz, timestamptz, date, date),
  public.calendar_update_event(uuid, integer, text, text, text, timestamptz, timestamptz, date, date),
  public.calendar_delete_event(uuid, integer)
from public, anon, authenticated;
grant execute on function
  public.calendar_set_time_zone(text),
  public.calendar_create_team(text),
  public.calendar_team_members(uuid),
  public.calendar_create_invite(uuid, text),
  public.calendar_accept_invite(text),
  public.calendar_remove_member(uuid, uuid),
  public.calendar_list_events(date, date, timestamptz, timestamptz, text, uuid),
  public.calendar_create_event(uuid, text, text, text, timestamptz, timestamptz, date, date),
  public.calendar_update_event(uuid, integer, text, text, text, timestamptz, timestamptz, date, date),
  public.calendar_delete_event(uuid, integer)
to authenticated;

commit;
