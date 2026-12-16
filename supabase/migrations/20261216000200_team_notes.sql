begin;

alter table public.personal_notes add column team_id uuid references public.teams(id) on delete set null;
create index personal_notes_team_updated_idx on public.personal_notes (team_id, updated_at desc, id)
  where team_id is not null;

drop policy own_personal_notes on public.personal_notes;

create policy visible_personal_notes on public.personal_notes for select to authenticated
  using (
    (team_id is null and owner_id = (select auth.uid()))
    or team_id in (select calendar_private.my_team_ids())
  );

create policy create_own_personal_notes on public.personal_notes for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (team_id is null or team_id in (select calendar_private.my_team_ids()))
  );

create policy update_own_personal_notes on public.personal_notes for update to authenticated
  using (
    owner_id = (select auth.uid())
    and (team_id is null or team_id in (select calendar_private.my_team_ids()))
  )
  with check (
    owner_id = (select auth.uid())
    and (team_id is null or team_id in (select calendar_private.my_team_ids()))
  );

create policy delete_own_personal_notes on public.personal_notes for delete to authenticated
  using (
    owner_id = (select auth.uid())
    and (team_id is null or team_id in (select calendar_private.my_team_ids()))
  );

commit;
