begin;

create table public.agenda_events (
  id uuid primary key default gen_random_uuid(),
  city_id uuid not null references public.cities(id),
  slug text not null unique,
  scout_ids text[] not null,
  scout_identity text,
  scout_fingerprint text not null,
  scout_revision_at timestamptz not null,
  scout_generated_at timestamptz not null,
  scout_window jsonb not null,
  scout_record jsonb not null,
  state text not null default 'pending' check (state in ('pending', 'approved', 'published', 'discarded')),
  revision integer not null default 1,
  editorial_draft jsonb,
  review_note text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  published_content jsonb,
  published_at timestamptz,
  public_ends_on date,
  unique (city_id, scout_identity),
  check ((published_content is null) = (public_ends_on is null)),
  check ((published_content is null) = (published_at is null))
);

create index agenda_events_scout_ids on public.agenda_events using gin (scout_ids);
create index agenda_events_public_date on public.agenda_events (public_ends_on) where published_content is not null;
create index agenda_events_review on public.agenda_events (state, scout_revision_at desc);

alter table public.agenda_events enable row level security;
revoke all on public.agenda_events from public, anon, authenticated;
grant select (slug, published_content, published_at, public_ends_on) on public.agenda_events to anon, authenticated;
grant select, insert, update on public.agenda_events to service_role;
create policy agenda_events_public on public.agenda_events for select to anon, authenticated
using (published_content is not null);

create function public.import_scout_agenda(
  p_city_slug text, p_revision_at timestamptz, p_generated_at timestamptz,
  p_window jsonb, p_rows jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  city uuid;
  item jsonb;
  source_record jsonb;
  source_id text;
  source_slug text;
  identity_key text;
  fingerprint text;
  matched public.agenda_events%rowtype;
  other_id uuid;
  new_state text;
  retain_publication boolean;
  inserted int := 0;
  updated int := 0;
  unchanged int := 0;
  stale int := 0;
  withdrawn int := 0;
begin
  select id into city from public.cities where slug = p_city_slug and is_active;
  if city is null then raise exception using errcode = 'P0002', message = 'Unknown city'; end if;
  perform pg_advisory_xact_lock(hashtextextended('scout-agenda:' || city::text, 0));

  for item in select value from jsonb_array_elements(p_rows) loop
    source_record := item->'record';
    source_id := source_record->>'event_id';
    source_slug := 'scout-' || p_city_slug || '-' || source_id;
    identity_key := item->>'identity';
    fingerprint := item->>'fingerprint';
    if source_id is null or source_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(source_id) > 140
      or fingerprint is null or fingerprint !~ '^[a-f0-9]{64}$'
      or (identity_key is not null and identity_key !~ '^[a-f0-9]{64}$')
      or coalesce(source_record->>'status', '') not in ('verified', 'single_source', 'pending_review', 'cancelled')
      or (source_record ? 'archive_reason' and (
        source_record->>'archive_reason' is distinct from 'duplicate'
        or source_record->>'status' <> 'cancelled'
        or identity_key is not null
      ))
    then raise exception using errcode = '22023', message = 'Invalid Scout record'; end if;

    select * into matched from public.agenda_events
    where city_id = city and scout_ids @> array[source_id] for update;
    -- Keep archived identifiers out of the agenda even if a later batch omits the archive action.
    if matched.scout_record->>'archive_reason' = 'duplicate' and source_record->>'archive_reason' is null then
      if p_revision_at < matched.scout_revision_at then stale := stale + 1;
      else unchanged := unchanged + 1; end if;
      continue;
    end if;
    select id into other_id from public.agenda_events where city_id = city and scout_identity = identity_key;
    if matched.id is not null and other_id is not null and matched.id <> other_id then
      raise exception using errcode = '23505', message = 'Scout identity collision';
    end if;
    if matched.id is null and other_id is not null then
      select * into matched from public.agenda_events where id = other_id for update;
    end if;

    -- An archived alias must not withdraw the event into which it was merged.
    if source_record->>'archive_reason' = 'duplicate' and matched.id is not null and matched.slug <> source_slug then
      if p_revision_at < matched.scout_revision_at then
        stale := stale + 1;
        continue;
      end if;
      update public.agenda_events set scout_ids = array_remove(scout_ids, source_id) where id = matched.id;
      matched := null;
    end if;
    new_state := case when source_record->>'status' = 'cancelled' then 'discarded' else 'pending' end;
    if matched.id is null then
      insert into public.agenda_events (
        city_id, slug, scout_ids, scout_identity, scout_fingerprint, scout_revision_at,
        scout_generated_at, scout_window, scout_record, state
      ) values (
        city, source_slug, array[source_id], identity_key, fingerprint, p_revision_at,
        p_generated_at, p_window, source_record, new_state
      );
      inserted := inserted + 1;
    elsif p_revision_at < matched.scout_revision_at then
      stale := stale + 1;
    elsif p_revision_at = matched.scout_revision_at and matched.scout_fingerprint <> fingerprint then
      raise exception using errcode = '23505', message = 'Scout revision collision';
    elsif matched.scout_fingerprint = fingerprint then
      update public.agenda_events set
        scout_ids = case when source_id = any(scout_ids) then scout_ids else array_append(scout_ids, source_id) end,
        scout_revision_at = p_revision_at, scout_generated_at = p_generated_at, scout_window = p_window,
        scout_record = source_record
      where id = matched.id and
        (p_revision_at > matched.scout_revision_at or not (source_id = any(matched.scout_ids))
          or (source_record->>'archive_reason') is distinct from (matched.scout_record->>'archive_reason'));
      unchanged := unchanged + 1;
    else
      retain_publication := new_state <> 'discarded';
      update public.agenda_events set
        scout_ids = case when source_id = any(scout_ids) then scout_ids else array_append(scout_ids, source_id) end,
        scout_identity = identity_key, scout_fingerprint = fingerprint, scout_revision_at = p_revision_at,
        scout_generated_at = p_generated_at, scout_window = p_window, scout_record = source_record,
        state = new_state, revision = revision + 1, editorial_draft = null, review_note = null,
        reviewed_by = null, reviewed_at = null,
        published_content = case when retain_publication then published_content end,
        published_at = case when retain_publication then published_at end,
        public_ends_on = case when retain_publication then public_ends_on end
      where id = matched.id;
      updated := updated + 1;
      if not retain_publication and matched.published_content is not null then withdrawn := withdrawn + 1; end if;
    end if;
  end loop;

  return jsonb_build_object('inserted', inserted, 'updated', updated, 'unchanged', unchanged, 'stale', stale, 'withdrawn', withdrawn);
end;
$$;

create function public.review_scout_agenda(
  p_id uuid, p_revision int, p_actor uuid, p_action text, p_draft jsonb default null, p_note text default null
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_event public.agenda_events%rowtype;
  city_slug text;
  city_name text;
  first_day date;
  last_day date;
begin
  select * into current_event from public.agenda_events where id = p_id for update;
  if current_event.id is null or current_event.revision <> p_revision or p_actor is null then return false; end if;

  if p_action = 'approve' then
    if current_event.state <> 'pending' or current_event.scout_record->>'status' = 'cancelled' then return false; end if;
    if (
      current_event.scout_record->>'status' <> 'verified'
      or exists (
        select 1 from jsonb_array_elements(current_event.scout_record->'contradictions') c
        where nullif(btrim(c->>'resolution'), '') is null or c->>'resolution' ~* '^\s*pendiente'
      )
    ) and nullif(btrim(p_note), '') is null then return false; end if;

    first_day := (p_draft->>'startsOn')::date;
    last_day := coalesce((p_draft->>'endsOn')::date, first_day);
    if first_day is null or last_day < first_day or nullif(btrim(p_draft->>'title'), '') is null
      or nullif(btrim(p_draft->>'description'), '') is null or nullif(btrim(p_draft->>'locationLabel'), '') is null
    then return false; end if;

    update public.agenda_events set state = 'approved', revision = revision + 1,
      editorial_draft = jsonb_build_object(
        'title', p_draft->>'title', 'description', p_draft->>'description',
        'startsOn', first_day, 'endsOn', last_day,
        'startsAt', p_draft->>'startsAt', 'endsAt', p_draft->>'endsAt',
        'locationLabel', p_draft->>'locationLabel', 'venueNote', p_draft->>'venueNote',
        'organizer', p_draft->>'organizer'
      ), review_note = p_note, reviewed_by = p_actor, reviewed_at = now()
    where id = p_id;
  elsif p_action = 'publish' then
    if current_event.state <> 'approved' or current_event.editorial_draft is null then return false; end if;
    select slug, name into city_slug, city_name from public.cities where id = current_event.city_id and is_active;
    if city_slug is null then return false; end if;
    update public.agenda_events set state = 'published', revision = revision + 1,
      published_content = editorial_draft || jsonb_build_object(
        'city', jsonb_build_object('slug', city_slug, 'name', city_name),
        'category', scout_record->>'category',
        'sources', scout_record->'sources',
        'verifiedOn', (reviewed_at at time zone 'Europe/Madrid')::date
      ), published_at = now(), public_ends_on = (editorial_draft->>'endsOn')::date
    where id = p_id;
  elsif p_action in ('discard', 'reopen') then
    if p_action = 'reopen' and (current_event.state not in ('approved', 'discarded') or current_event.scout_record->>'status' = 'cancelled') then return false; end if;
    if p_action = 'discard' and current_event.state = 'discarded' then return false; end if;
    update public.agenda_events set
      state = case when p_action = 'discard' then 'discarded' else 'pending' end,
      revision = revision + 1, reviewed_by = p_actor, reviewed_at = now(),
      published_content = case when p_action = 'reopen' then published_content end,
      published_at = case when p_action = 'reopen' then published_at end,
      public_ends_on = case when p_action = 'reopen' then public_ends_on end
    where id = p_id;
  else
    return false;
  end if;
  return true;
end;
$$;

revoke execute on function public.import_scout_agenda(text, timestamptz, timestamptz, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.review_scout_agenda(uuid, int, uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.import_scout_agenda(text, timestamptz, timestamptz, jsonb, jsonb) to service_role;
grant execute on function public.review_scout_agenda(uuid, int, uuid, text, jsonb, text) to service_role;

commit;
