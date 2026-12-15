begin;

alter table public.events
  add column is_task boolean not null default false,
  add column completed_at timestamptz,
  add column planning_minutes integer,
  add constraint event_completion check (completed_at is null or (is_task and planning_minutes is null)),
  drop constraint event_period,
  add constraint event_period check (
    (planning_minutes is null and (
      (starts_at is not null and ends_at is not null and start_date is null and end_date is null
        and isfinite(starts_at) and isfinite(ends_at) and starts_at < ends_at)
      or (start_date is not null and end_date is not null and starts_at is null and ends_at is null
        and isfinite(start_date) and isfinite(end_date) and start_date < end_date)
    ))
    or (planning_minutes is not null and planning_minutes between 15 and 480
      and planning_minutes % 15 = 0 and num_nonnulls(starts_at, ends_at, start_date, end_date) = 0)
  );

create index events_planning_idx on public.events (created_at, id) where planning_minutes is not null;

alter table public.team_members add column share_availability boolean not null default false;

drop function public.calendar_create_event(uuid, text, text, text, timestamptz, timestamptz, date, date);
drop function public.calendar_update_event(uuid, integer, text, text, text, timestamptz, timestamptz, date, date);

create function public.calendar_create_event(
  p_team uuid, p_title text, p_description text, p_location text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_start_date date, p_end_date date,
  p_is_task boolean default false, p_planning_minutes integer default null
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
    owner_id, team_id, title, description, location, starts_at, ends_at, start_date, end_date,
    created_by, updated_by, is_task, planning_minutes
  ) values (
    case when p_team is null then actor_id end, p_team, btrim(p_title), p_description, p_location,
    p_starts_at, p_ends_at, p_start_date, p_end_date, actor_id, actor_id, p_is_task, p_planning_minutes
  ) returning * into result;
  return result;
end;
$$;

create function public.calendar_update_event(
  p_event uuid, p_version integer, p_title text, p_description text, p_location text,
  p_starts_at timestamptz, p_ends_at timestamptz, p_start_date date, p_end_date date,
  p_planning_minutes integer default null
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
    planning_minutes = p_planning_minutes,
    completed_at = case when p_planning_minutes is null then completed_at end,
    updated_by = actor_id, updated_at = clock_timestamp(), version = version + 1
  where id = p_event returning * into result;
  return result;
end;
$$;

create function public.calendar_complete_task(p_event uuid, p_version integer, p_completed boolean)
returns public.events
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  result public.events;
begin
  perform calendar_private.lock_event(p_event, p_version, actor_id);
  select * into result from public.events where id = p_event;
  if not result.is_task or result.planning_minutes is not null or p_completed is null then
    raise sqlstate 'PT400' using message = 'invalid_input';
  end if;
  if (result.completed_at is not null) = p_completed then
    return result;
  end if;
  update public.events set
    completed_at = case when p_completed then clock_timestamp() end,
    updated_by = actor_id, updated_at = clock_timestamp(), version = version + 1
  where id = p_event returning * into result;
  return result;
end;
$$;

create function public.calendar_share_availability(p_team uuid, p_share boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
begin
  update public.team_members set share_availability = p_share
  where team_id = p_team and user_id = actor_id;
  if not found then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;
  return p_share;
end;
$$;

-- Only free counts leave this function. Personal calendars are included for
-- the requester and members who opted in for this specific team.
create function public.calendar_suggest_slots(p_event uuid, p_from date, p_time_zone text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  target public.events;
begin
  if p_from is null or p_from not between date '0001-01-01' and date '9999-12-24' then
    raise sqlstate 'PT400' using message = 'invalid_range';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise sqlstate 'PT400' using message = 'invalid_time_zone';
  end if;

  select * into target from public.events
  where id = p_event and planning_minutes is not null
    and (owner_id = actor_id or team_id in (select calendar_private.my_team_ids()));
  if not found then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;

  return (
    with participants as (
      select profiles.user_id, profiles.time_zone from public.profiles
      where profiles.user_id = actor_id
      union all
      select members.user_id, profiles.time_zone from public.team_members members
      join public.profiles on profiles.user_id = members.user_id
      where members.team_id = target.team_id and members.user_id <> actor_id and members.share_availability
    ), candidates as (
      select p_from + days.offset_days as day,
        ((p_from + days.offset_days) + time '09:00' + make_interval(mins => slots.minute)) at time zone p_time_zone as starts_at,
        ((p_from + days.offset_days) + time '09:00' + make_interval(mins => slots.minute + target.planning_minutes)) at time zone p_time_zone as ends_at
      from generate_series(0, 6) as days(offset_days)
      cross join generate_series(0, 540 - target.planning_minutes, 30) as slots(minute)
    ), busy as materialized (
      select participants.user_id,
        coalesce(events.starts_at, events.start_date::timestamp at time zone participants.time_zone) as starts_at,
        coalesce(events.ends_at, events.end_date::timestamp at time zone participants.time_zone) as ends_at
      from participants
      join public.events on (events.owner_id = participants.user_id or exists (
        select 1 from public.team_members memberships
        where memberships.user_id = participants.user_id and memberships.team_id = events.team_id
      ))
      where events.completed_at is null and (
        (events.starts_at is not null and events.starts_at < ((p_from + 7)::timestamp at time zone p_time_zone)
          and events.ends_at > (p_from::timestamp at time zone p_time_zone))
        or (events.start_date is not null and events.start_date < p_from + 9 and events.end_date > p_from - 2)
      )
    ), scored as (
      select candidates.*, (select count(*) from participants where not exists (
        select 1 from busy where busy.user_id = participants.user_id
          and busy.starts_at < candidates.ends_at and busy.ends_at > candidates.starts_at
      )) as available
      from candidates
      where candidates.starts_at >= statement_timestamp()
        and candidates.ends_at = candidates.starts_at + make_interval(mins => target.planning_minutes)
    ), ranked as (
      select *, row_number() over (partition by day order by available desc, starts_at) as day_rank
      from scored
    )
    select jsonb_build_object(
      'total', case when target.team_id is null then 1 else
        (select count(*) from public.team_members where team_id = target.team_id) end,
      'checked', (select count(*) from participants),
      'slots', (select coalesce(jsonb_agg(jsonb_build_object(
        'starts_at', starts_at, 'ends_at', ends_at, 'available', available
      ) order by available desc, day_rank, starts_at), '[]'::jsonb) from (
        select * from ranked order by available desc, day_rank, starts_at limit 12
      ) suggestions)
    )
  );
end;
$$;

revoke execute on function
  public.calendar_create_event(uuid, text, text, text, timestamptz, timestamptz, date, date, boolean, integer),
  public.calendar_update_event(uuid, integer, text, text, text, timestamptz, timestamptz, date, date, integer),
  public.calendar_complete_task(uuid, integer, boolean),
  public.calendar_share_availability(uuid, boolean),
  public.calendar_suggest_slots(uuid, date, text)
from public, anon, authenticated;

grant execute on function
  public.calendar_create_event(uuid, text, text, text, timestamptz, timestamptz, date, date, boolean, integer),
  public.calendar_update_event(uuid, integer, text, text, text, timestamptz, timestamptz, date, date, integer),
  public.calendar_complete_task(uuid, integer, boolean),
  public.calendar_share_availability(uuid, boolean),
  public.calendar_suggest_slots(uuid, date, text)
to authenticated;

commit;
