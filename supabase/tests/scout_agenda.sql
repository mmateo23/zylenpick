begin;

insert into public.cities (id, slug, name)
values ('ba700000-0000-4000-8000-000000000001', 'agenda-ensayo', 'Agenda de ensayo');

set local role service_role;
do $$
declare
  row_id uuid;
  actor uuid := 'ba700000-0000-4000-8000-000000000002';
  item jsonb := jsonb_build_object(
    'fingerprint', repeat('a', 64), 'identity', repeat('b', 64),
    'record', '{"event_id":"recital","name":"Recital","status":"single_source","category":"musica","sources":[{"url":"https://example.test/agenda","publisher":"Fuente de ensayo","accessed":"2026-12-15"}],"contradictions":[],"notes":"Interno"}'::jsonb
  );
  draft jsonb := '{"title":"Recital","description":"Descripción editorial","startsOn":"2026-12-19","locationLabel":"Teatro","injected":"No publicar"}';
  receipt jsonb;
begin
  receipt := public.import_scout_agenda('agenda-ensayo','2026-12-15','2026-12-15','{}',jsonb_build_array(item));
  if receipt->>'inserted' <> '1' then raise exception 'First import failed'; end if;
  select id into row_id from public.agenda_events where slug = 'scout-agenda-ensayo-recital';
  if public.review_scout_agenda(row_id, 1, actor, 'publish') then raise exception 'Draft published'; end if;
  if public.review_scout_agenda(row_id, 1, actor, 'approve', draft) then raise exception 'Single-source approval without note'; end if;
  if not public.review_scout_agenda(row_id, 1, actor, 'approve', draft, 'Contrastado para ensayo') then raise exception 'Approval failed'; end if;
  if exists (select 1 from public.agenda_events where id=row_id and published_content is not null) then raise exception 'Approval leaked'; end if;
  if not public.review_scout_agenda(row_id, 2, actor, 'publish') then raise exception 'Publish failed'; end if;
  if not exists (
    select 1 from public.agenda_events where id=row_id and published_content->>'endsOn' = '2026-12-19'
    and not published_content ? 'injected' and not published_content ? 'notes'
  ) then raise exception 'Invalid public snapshot'; end if;

  item := jsonb_set(item, '{record,event_id}', '"recital-alias"');
  receipt := public.import_scout_agenda('agenda-ensayo','2026-12-16','2026-12-16','{}',jsonb_build_array(item));
  if receipt->>'unchanged' <> '1' then raise exception 'Alias duplicated'; end if;
  if not exists (select 1 from public.agenda_events where id=row_id and revision=3 and cardinality(scout_ids)=2)
    then raise exception 'Alias changed editorial state'; end if;
  receipt := public.import_scout_agenda('agenda-ensayo','2026-12-15','2026-12-15','{}',jsonb_build_array(item));
  if receipt->>'stale' <> '1' then raise exception 'Outdated revision accepted'; end if;
  item := jsonb_set(item,'{fingerprint}',to_jsonb(repeat('c',64)));
  begin
    perform public.import_scout_agenda('agenda-ensayo','2026-12-16','2026-12-16','{}',jsonb_build_array(item));
    raise exception 'Overwrote same revision';
  exception when unique_violation then null;
  end;
  receipt := public.import_scout_agenda('agenda-ensayo','2026-12-17','2026-12-17','{}',jsonb_build_array(item));
  if receipt->>'updated' <> '1' or not exists (
    select 1 from public.agenda_events where id=row_id and revision=4 and state='pending' and published_content is not null
  ) then raise exception 'Re-import did not preserve the published version'; end if;
  if public.review_scout_agenda(row_id, 3, actor, 'discard') then raise exception 'Stale editorial revision accepted'; end if;

  -- The alias was originally coalesced with the canonical event. Scout then archived it.
  receipt := public.import_scout_agenda('agenda-ensayo','2026-12-18','2026-12-18','{}',jsonb_build_array(
    jsonb_set(item - 'identity', '{record}', (item->'record') || '{"status":"cancelled","archive_reason":"duplicate"}')
  ));
  if receipt->>'inserted' <> '1' or receipt->>'withdrawn' <> '0' then raise exception 'Duplicate withdrew the original'; end if;
  if not exists (select 1 from public.agenda_events where id=row_id and published_content is not null) then
    raise exception 'Original is missing from Agenda';
  end if;
  if not exists (
    select 1 from public.agenda_events where slug='scout-agenda-ensayo-recital-alias' and state='discarded'
    and published_content is null and scout_record->>'archive_reason'='duplicate'
  ) then raise exception 'Duplicate was not archived privately'; end if;
  receipt := public.import_scout_agenda('agenda-ensayo','2026-12-19','2026-12-19','{}',jsonb_build_array(item));
  if receipt->>'unchanged' <> '1' then raise exception 'Archived duplicate was reopened'; end if;
  if public.review_scout_agenda((select id from public.agenda_events where slug='scout-agenda-ensayo-recital-alias'),1,actor,'reopen') then
    raise exception 'Archived duplicate entered editorial review';
  end if;

  item := jsonb_set(item,'{record,event_id}','"recital"');
  item := jsonb_set(jsonb_set(item,'{fingerprint}',to_jsonb(repeat('d',64))),'{record,status}','"cancelled"');
  receipt := public.import_scout_agenda('agenda-ensayo','2026-12-18','2026-12-18','{}',jsonb_build_array(item));
  if receipt->>'withdrawn' <> '1' or not exists (
    select 1 from public.agenda_events where id=row_id and state='discarded' and published_content is null and not scout_record ? 'archive_reason'
  ) then raise exception 'Cancellation is still public'; end if;
  if public.review_scout_agenda(row_id, 5, actor, 'reopen') then raise exception 'Cancelled record reopened'; end if;

  begin
    perform public.import_scout_agenda('agenda-ensayo','2026-12-19','2026-12-19','{}',jsonb_build_array(
      jsonb_set(item - 'identity', '{record,event_id}', '"atomic-first"'),
      jsonb_set(item, '{record,event_id}', '"Invalid ID"')
    ));
    raise exception 'Invalid batch accepted';
  exception when invalid_parameter_value then null;
  end;
  if exists (select 1 from public.agenda_events where slug = 'scout-agenda-ensayo-atomic-first') then
    raise exception 'Partially imported an invalid batch';
  end if;
end $$;

reset role;
set local role anon;
do $$
begin
  if exists (select slug from public.agenda_events where slug = 'scout-agenda-ensayo-recital') then
    raise exception 'Draft visible to anon';
  end if;
  if has_column_privilege('public.agenda_events', 'scout_record', 'SELECT')
    or has_table_privilege('public.agenda_events', 'UPDATE')
    or has_function_privilege('public.import_scout_agenda(text,timestamptz,timestamptz,jsonb,jsonb)', 'EXECUTE')
  then raise exception 'Anonymous privilege escalation'; end if;
end $$;

reset role;
set local role authenticated;
do $$
begin
  if has_column_privilege('public.agenda_events', 'review_note', 'SELECT')
    or has_table_privilege('public.agenda_events', 'INSERT')
    or has_function_privilege('public.review_scout_agenda(uuid,int,uuid,text,jsonb,text)', 'EXECUTE')
  then raise exception 'Non-admin review access'; end if;
end $$;

rollback;
