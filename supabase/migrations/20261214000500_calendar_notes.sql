begin;

create table public.calendar_notes (
  owner_id uuid not null references public.profiles(user_id) on delete cascade,
  note_date date not null,
  note_text text not null check (char_length(note_text) <= 84),
  color text not null check (color in ('yellow', 'pink', 'mint', 'sky')),
  primary key (owner_id, note_date)
);

alter table public.calendar_notes enable row level security;

revoke all on public.calendar_notes from public, anon, authenticated;
grant select, insert, update, delete on public.calendar_notes to authenticated;

create policy own_calendar_notes on public.calendar_notes for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create function public.calendar_list_notes()
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_object_agg(
    to_char(note_date, 'YYYY-MM-DD'),
    jsonb_build_object('text', note_text, 'color', color)
  ), '{}'::jsonb)
  from public.calendar_notes
  where owner_id = (select auth.uid());
$$;

revoke execute on function public.calendar_list_notes() from public, anon, authenticated;
grant execute on function public.calendar_list_notes() to authenticated;

commit;
