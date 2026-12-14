begin;

create table public.team_join_codes (
  team_id uuid primary key references public.teams(id) on delete cascade,
  code_hash bytea not null unique
);

alter table public.team_join_codes enable row level security;
revoke all on public.team_join_codes from public, anon, authenticated;

create function public.calendar_rotate_team_code(p_team uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  new_code text := upper(substr(encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), 1, 20));
begin
  perform calendar_private.lock_admin_team(p_team, actor_id);
  insert into public.team_join_codes (team_id, code_hash)
  values (p_team, sha256(convert_to(new_code, 'UTF8')))
  on conflict (team_id) do update set code_hash = excluded.code_hash;
  return jsonb_build_object('code', new_code);
end;
$$;

create function public.calendar_create_team_with_code(p_name text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  new_team public.teams := public.calendar_create_team(p_name);
begin
  return to_jsonb(new_team) || public.calendar_rotate_team_code(new_team.id);
end;
$$;

create function public.calendar_join_team(p_code text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  normalized_code text := upper(regexp_replace(p_code, '[[:space:]-]+', '', 'g'));
  submitted_hash bytea;
  target_team uuid;
begin
  if normalized_code is null or normalized_code !~ '^[0-9A-F]{20}$' then
    raise sqlstate 'PT400' using message = 'invalid_team_code';
  end if;
  submitted_hash := sha256(convert_to(normalized_code, 'UTF8'));
  select team_id into target_team from public.team_join_codes where code_hash = submitted_hash;
  if not found then
    raise sqlstate 'PT404' using message = 'team_code_not_found';
  end if;

  perform 1 from public.teams where id = target_team for update;
  if not exists (select 1 from public.team_join_codes where team_id = target_team and code_hash = submitted_hash) then
    raise sqlstate 'PT404' using message = 'team_code_not_found';
  end if;

  insert into public.team_members (team_id, user_id, role) values (target_team, actor_id, 'member')
  on conflict (team_id, user_id) do nothing;
  return jsonb_build_object('team_id', target_team);
end;
$$;

create or replace function public.calendar_remove_member(p_team uuid, p_member uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor_id uuid := calendar_private.actor();
  member_role text;
begin
  perform calendar_private.lock_admin_team(p_team, actor_id);
  select role into member_role from public.team_members where team_id = p_team and user_id = p_member;
  if not found then
    raise sqlstate 'PT404' using message = 'not_found';
  end if;
  if member_role = 'admin' then
    raise sqlstate 'PT409' using message = 'admin_cannot_be_removed';
  end if;

  delete from public.team_members where team_id = p_team and user_id = p_member;
  delete from public.team_join_codes where team_id = p_team;
end;
$$;

revoke execute on function public.calendar_create_team(text) from authenticated;
drop function public.calendar_create_invite(uuid, text), public.calendar_accept_invite(text);

-- Existing password accounts can sign in under the same rules as new accounts.
update auth.users as users
set email_confirmed_at = now(), confirmation_token = '', updated_at = now()
where users.email_confirmed_at is null
  and users.confirmation_sent_at is not null
  and nullif(users.encrypted_password, '') is not null
  and users.raw_app_meta_data ->> 'provider' = 'email'
  and exists (select 1 from public.profiles where user_id = users.id);

revoke execute on function public.calendar_rotate_team_code(uuid), public.calendar_create_team_with_code(text), public.calendar_join_team(text)
from public, anon, authenticated;
grant execute on function public.calendar_rotate_team_code(uuid), public.calendar_create_team_with_code(text), public.calendar_join_team(text)
to authenticated;

commit;
