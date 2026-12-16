begin;

create table public.personal_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(user_id) on delete cascade,
  section text not null check (section in ('general', 'ideas', 'tasks', 'meetings')),
  title text not null default '' check (char_length(title) <= 120),
  content text not null check (char_length(content) <= 10000),
  updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0)
);

create index personal_notes_owner_updated_idx on public.personal_notes (owner_id, updated_at desc, id);

alter table public.personal_notes enable row level security;
revoke all on public.personal_notes from public, anon, authenticated;
grant select, insert, update, delete on public.personal_notes to authenticated;

create policy own_personal_notes on public.personal_notes for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

insert into public.personal_notes (owner_id, section, title, content, updated_at)
select owner_id, 'general', 'Takvim notu · ' || to_char(note_date, 'DD.MM.YYYY'), note_text,
  note_date::timestamp at time zone 'UTC'
from public.calendar_notes;

commit;
