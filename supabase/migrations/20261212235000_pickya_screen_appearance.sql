begin;

-- Keep RLS and the existing server-only RPC grants. Existing TVs keep their
-- original layout until a manager publishes an appearance.
create function private.valid_screen_appearance(value jsonb)
returns boolean language sql immutable security invoker set search_path = '' as $$
  select coalesce(
    jsonb_typeof(value) = 'object'
    and (value - array['palette','orientation','waitingStyle','brandColor']) = '{}'::jsonb
    and value->>'palette' in ('cream','burgundy','charcoal','natural','terracotta','sand','brand')
    and value->>'orientation' in ('landscape','portrait')
    and value->>'waitingStyle' in ('editorial','cinematic','gastronomic')
    and case when value->>'palette' = 'brand'
      then value->>'brandColor' in ('#741314','#24110E','#263F35','#273A55')
      else not (value ? 'brandColor') end,
    false
  );
$$;

revoke all on function private.valid_screen_appearance(jsonb) from public, anon, authenticated;
grant execute on function private.valid_screen_appearance(jsonb) to service_role;

alter table private.venue_screens
  add column appearance jsonb check (appearance is null or private.valid_screen_appearance(appearance));

create or replace function public.manage_venue_screen(
  p_actor_id uuid, p_venue_id uuid, p_operation text, p_payload jsonb
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  screen private.venue_screens;
  items jsonb;
  item jsonb;
  start_time timestamptz;
  end_time timestamptz;
begin
  -- The application supplies the actor only after validating their Auth session.
  if not exists (
    select 1 from public.venue_memberships m
    where m.venue_id = p_venue_id and m.profile_id = p_actor_id
      and m.membership_role in ('owner', 'manager')
  ) then return null; end if;

  if p_operation = 'read' then
    select * into screen from private.venue_screens where venue_id = p_venue_id;
    return jsonb_build_object(
      'active', coalesce(screen.active, false), 'playlist', coalesce(screen.playlist, '[]'::jsonb),
      'startsAt', screen.starts_at, 'endsAt', screen.ends_at, 'revision', coalesce(screen.revision, 0),
      'paired', screen.device_hash is not null, 'lastSeenAt', screen.last_seen_at,
      'pairingExpiresAt', screen.pairing_expires_at, 'appearance', screen.appearance,
      'sources', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', s.source_id, 'kind', s.source_kind, 'title', s.title, 'imageUrl', s.image_url,
          'brand', s.brand, 'startsAt', s.starts_at, 'endsAt', s.ends_at
        ) order by s.source_kind, s.title, s.source_id) from private.venue_screen_sources(p_venue_id) s
      ), '[]'::jsonb)
    );
  end if;

  if p_operation is null or p_operation not in ('pair', 'save', 'active', 'disconnect', 'appearance') then return null; end if;
  insert into private.venue_screens (venue_id) values (p_venue_id) on conflict do nothing;
  select * into screen from private.venue_screens where venue_id = p_venue_id for update;

  if p_operation = 'pair' then
    if coalesce(p_payload->>'hash', '') !~ '^[0-9a-f]{64}$' then return null; end if;
    update private.venue_screens set pairing_hash = p_payload->>'hash',
      pairing_expires_at = clock_timestamp() + interval '10 minutes'
      where venue_id = p_venue_id returning * into screen;
  elsif p_operation = 'appearance' then
    if p_payload->>'revision' is distinct from screen.revision::text
      then return jsonb_build_object('error', 'conflict'); end if;
    if not private.valid_screen_appearance(p_payload->'appearance')
      then return jsonb_build_object('error', 'invalid_appearance'); end if;
    update private.venue_screens
      set appearance = p_payload->'appearance', revision = revision + 1
      where venue_id = p_venue_id returning * into screen;
  elsif p_operation = 'disconnect' then
    update private.venue_screens set device_hash = null, last_seen_at = null, active = false,
      pairing_hash = null, pairing_expires_at = null where venue_id = p_venue_id;
  elsif p_operation = 'active' then
    if jsonb_typeof(p_payload->'active') is distinct from 'boolean' then return null; end if;
    if (p_payload->>'active')::boolean and (screen.device_hash is null or jsonb_array_length(screen.playlist) = 0)
      then return jsonb_build_object('error', 'not_ready'); end if;
    update private.venue_screens set active = (p_payload->>'active')::boolean where venue_id = p_venue_id;
  else
    if p_payload->>'revision' is distinct from screen.revision::text
      then return jsonb_build_object('error', 'conflict'); end if;
    items := p_payload->'playlist';
    if jsonb_typeof(items) is distinct from 'array' then return null; end if;
    if jsonb_array_length(items) > 40 then return null; end if;
    for item in select value from jsonb_array_elements(items) loop
      if jsonb_typeof(item->'seconds') is distinct from 'number'
        or coalesce(item->>'seconds', '') !~ '^([3-9]|[1-9][0-9]|1[01][0-9]|120)$'
        or not exists (select 1 from private.venue_screen_sources(p_venue_id) s where s.source_id = item->>'sourceId')
        then return jsonb_build_object('error', 'invalid_source'); end if;
    end loop;
    if (select count(distinct value->>'sourceId') from jsonb_array_elements(items)) <> jsonb_array_length(items)
      then return null; end if;
    start_time := (p_payload->>'startsAt')::timestamptz;
    end_time := (p_payload->>'endsAt')::timestamptz;
    if start_time >= end_time then return null; end if;
    update private.venue_screens set playlist = (
      select coalesce(jsonb_agg(jsonb_build_object('sourceId', value->>'sourceId', 'seconds', value->'seconds')
        order by ordinality), '[]'::jsonb) from jsonb_array_elements(items) with ordinality
    ), starts_at = start_time, ends_at = end_time, revision = revision + 1,
       active = active and jsonb_array_length(items) > 0
      where venue_id = p_venue_id returning * into screen;
  end if;
  return jsonb_build_object('ok', true, 'revision', screen.revision, 'expiresAt', screen.pairing_expires_at);
end;
$$;

create or replace function public.read_venue_screen(p_device_hash text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  screen private.venue_screens;
  sampled_at timestamptz;
  slides jsonb := '[]'::jsonb;
  state text := 'paused';
begin
  select * into screen from private.venue_screens where device_hash = p_device_hash for update;
  if not found then return null; end if;
  sampled_at := clock_timestamp();
  if screen.last_seen_at is null or screen.last_seen_at < sampled_at - interval '1 minute' then
    update private.venue_screens set last_seen_at = sampled_at where venue_id = screen.venue_id;
  end if;

  if screen.active then
    if (screen.starts_at is not null and screen.starts_at > sampled_at)
      or (screen.ends_at is not null and screen.ends_at <= sampled_at) then
      state := 'scheduled';
    else
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.source_id, 'kind', s.source_kind, 'title', s.title, 'imageUrl', s.image_url,
        'brand', s.brand, 'seconds', (i.value->>'seconds')::int,
        'endsAt', least(s.ends_at, screen.ends_at)
      ) order by i.ordinality), '[]'::jsonb) into slides
      from jsonb_array_elements(screen.playlist) with ordinality i
        join private.venue_screen_sources(screen.venue_id) s on s.source_id = i.value->>'sourceId'
      where (s.starts_at is null or s.starts_at <= sampled_at)
        and (s.ends_at is null or s.ends_at > sampled_at);
      state := case when jsonb_array_length(slides) > 0 then 'playing' else 'empty' end;
    end if;
  end if;
  -- Only selected media is returned. The shape identifies this venue's inventory
  -- so a future, explicitly opted-in shared source can be handled independently.
  return jsonb_build_object('state', state, 'slides', slides, 'placement', 'venue',
    'serverTime', sampled_at, 'appearance', screen.appearance,
    'waitingImages', case when screen.appearance->>'waitingStyle' = 'gastronomic' and state <> 'playing' then
      (select coalesce(jsonb_agg(images.image_url), '[]'::jsonb) from (
        select s.image_url from private.venue_screen_sources(screen.venue_id) s
        where s.source_kind in ('photo','product')
        order by s.source_kind, s.source_id limit 3
      ) images)
      else '[]'::jsonb end);
end;
$$;

commit;
