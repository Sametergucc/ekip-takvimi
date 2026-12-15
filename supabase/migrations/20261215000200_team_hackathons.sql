begin;

create table public.team_hackathons (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  application_deadline date not null,
  submission_deadline date not null,
  note text check (char_length(note) <= 5000),
  application_url text check (char_length(application_url) <= 2048 and application_url ~ '^https?://[^[:space:]]+$'),
  version integer not null default 1 check (version > 0),
  constraint hackathon_deadlines check (
    application_deadline >= date '0001-01-01'
    and submission_deadline <= date '9999-12-31'
    and application_deadline <= submission_deadline
  )
);

create index team_hackathons_deadline_idx on public.team_hackathons (team_id, application_deadline, submission_deadline, id);

create function calendar_private.bump_hackathon_version()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger bump_hackathon_version
before update on public.team_hackathons
for each row execute function calendar_private.bump_hackathon_version();

revoke execute on function calendar_private.bump_hackathon_version() from public, anon, authenticated;

alter table public.team_hackathons enable row level security;
revoke all on public.team_hackathons from public, anon, authenticated;
grant select, delete on public.team_hackathons to authenticated;
grant insert (team_id, title, application_deadline, submission_deadline, note, application_url)
  on public.team_hackathons to authenticated;
grant update (title, application_deadline, submission_deadline, note, application_url)
  on public.team_hackathons to authenticated;

create policy team_members_manage_hackathons on public.team_hackathons for all to authenticated
  using (team_id in (select calendar_private.my_team_ids()))
  with check (team_id in (select calendar_private.my_team_ids()));

commit;
