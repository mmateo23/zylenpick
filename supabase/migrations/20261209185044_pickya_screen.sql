begin;

create table private.venue_screens (
  venue_id uuid primary key references public.venues(id) on delete cascade,
  active boolean not null default false,
  playlist jsonb not null default '[]'::jsonb,
  starts_at timestamptz,
  ends_at timestamptz,
  revision integer not null default 0,
  pairing_hash text unique check (pairing_hash ~ '^[0-9a-f]{64}$'),
  pairing_expires_at timestamptz,
  device_hash text unique check (device_hash ~ '^[0-9a-f]{64}$'),
  last_seen_at timestamptz,
  check (starts_at is null or ends_at is null or starts_at < ends_at),
  check ((pairing_hash is null) = (pairing_expires_at is null))
);

alter table private.venue_screens enable row level security;
revoke all on private.venue_screens from public, anon, authenticated;
grant select, insert, update on private.venue_screens to service_role;

-- Each source belongs to the selected venue. Only public, active catalogue media
-- can be selected. A promotion's own schedule still applies during playback.
create function private.venue_screen_sources(p_venue_id uuid)
returns table (source_id text, source_kind text, title text, image_url text,
               brand text, starts_at timestamptz, ends_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with venue as (
    select v.* from public.venues v
    where v.id = p_venue_id and v.is_active and v.is_published and v.capture_status = 'complete'
      and exists (select 1 from public.cities c where c.id = v.city_id and c.is_active)
  ), media as (
    select 'photo:cover'::text as source_id, 'photo'::text as source_kind, v.name::text as title,
      v.cover_url as image_url, null::text as brand, null::timestamptz as starts_at, null::timestamptz as ends_at
      from venue v
    union all
    select 'photo:qr', 'photo', v.name, v.qr_hero_image_url, null, null, null
      from venue v where v.qr_enabled and v.qr_hero_image_url is distinct from v.cover_url
    union all
    select 'product:' || m.id, 'product', m.name, m.image_url, null, null, null
      from venue v join public.menu_items m on m.venue_id = v.id
      where m.is_available and m.capture_status = 'complete'
    union all
    select 'promotion:' || p.id, 'promotion', p.headline, p.image_url, p.brand_name, p.starts_at, p.ends_at
      from venue v join public.venue_qr_promotions p on p.venue_id = v.id
      where v.qr_enabled and p.is_enabled
  )
  select * from media
  where image_url ~ '^(https://[^/]|/[^/])' and strpos(image_url, chr(92)) = 0;
$$;

create function public.manage_venue_screen(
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
      'pairingExpiresAt', screen.pairing_expires_at,
      'sources', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', s.source_id, 'kind', s.source_kind, 'title', s.title, 'imageUrl', s.image_url,
          'brand', s.brand, 'startsAt', s.starts_at, 'endsAt', s.ends_at
        ) order by s.source_kind, s.title, s.source_id) from private.venue_screen_sources(p_venue_id) s
      ), '[]'::jsonb)
    );
  end if;

  if p_operation is null or p_operation not in ('pair', 'save', 'active', 'disconnect') then return null; end if;
  insert into private.venue_screens (venue_id) values (p_venue_id) on conflict do nothing;
  select * into screen from private.venue_screens where venue_id = p_venue_id for update;

  if p_operation = 'pair' then
    if coalesce(p_payload->>'hash', '') !~ '^[0-9a-f]{64}$' then return null; end if;
    update private.venue_screens set pairing_hash = p_payload->>'hash',
      pairing_expires_at = clock_timestamp() + interval '10 minutes'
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

create function public.pair_venue_screen(p_pairing_hash text, p_device_hash text)
returns boolean language sql security invoker set search_path = '' as $$
  with paired as (
    update private.venue_screens
    set device_hash = p_device_hash, pairing_hash = null, pairing_expires_at = null, last_seen_at = clock_timestamp()
    where pairing_hash = p_pairing_hash and pairing_expires_at > clock_timestamp()
      and p_device_hash ~ '^[0-9a-f]{64}$'
    returning 1
  )
  select exists (select 1 from paired);
$$;

create function public.read_venue_screen(p_device_hash text)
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
    'serverTime', sampled_at);
end;
$$;

revoke all on function private.venue_screen_sources(uuid),
  public.manage_venue_screen(uuid, uuid, text, jsonb),
  public.pair_venue_screen(text, text), public.read_venue_screen(text) from public, anon, authenticated;
grant execute on function private.venue_screen_sources(uuid),
  public.manage_venue_screen(uuid, uuid, text, jsonb),
  public.pair_venue_screen(text, text), public.read_venue_screen(text) to service_role;

commit;
