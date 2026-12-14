begin;

alter table public.profiles
  add column first_name text check (char_length(btrim(first_name)) between 1 and 60),
  add column last_name text check (char_length(btrim(last_name)) between 1 and 60);

create or replace function calendar_private.create_profile()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  first_name text := btrim(new.raw_user_meta_data ->> 'first_name');
  last_name text := btrim(new.raw_user_meta_data ->> 'last_name');
begin
  insert into public.profiles (user_id, first_name, last_name)
  values (
    new.id,
    case when jsonb_typeof(new.raw_user_meta_data -> 'first_name') = 'string'
      and char_length(first_name) between 1 and 60 then first_name end,
    case when jsonb_typeof(new.raw_user_meta_data -> 'last_name') = 'string'
      and char_length(last_name) between 1 and 60 then last_name end
  )
  on conflict do nothing;
  return new;
end;
$$;

grant update (first_name, last_name) on public.profiles to authenticated;

create policy own_profile_name on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.calendar_team_members(p_team uuid)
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
      jsonb_build_object('user_id', members.user_id, 'email', users.email, 'role', members.role,
        'first_name', profiles.first_name, 'last_name', profiles.last_name)
      order by members.joined_at, members.user_id
    ), '[]'::jsonb)
    from public.team_members as members
    join auth.users as users on users.id = members.user_id
    join public.profiles as profiles on profiles.user_id = members.user_id
    where members.team_id = p_team
  );
end;
$$;

commit;
