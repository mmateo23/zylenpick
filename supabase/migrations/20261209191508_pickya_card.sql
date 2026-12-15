begin;

create sequence private.venue_card_revisions;

create table private.venue_cards (
  venue_id uuid primary key references public.venues(id) on delete cascade,
  public_id uuid not null unique default gen_random_uuid(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 64),
  headline text not null default '' check (char_length(headline) <= 64),
  phone text not null default '' check (phone = '' or (
    phone ~ '^\+?[0-9 ().-]{5,30}$' and length(regexp_replace(phone, '[^0-9]', '', 'g')) >= 5
  )),
  destination text not null check (char_length(destination) <= 2048 and destination like 'https://%'),
  color text not null check (color in ('#741314', '#24110E', '#263F35', '#273A55')),
  active boolean not null default false,
  revision bigint not null,
  updated_at timestamptz not null default now(),
  google_started boolean not null default false,
  google_revision bigint not null default 0,
  google_lease uuid,
  google_lease_until timestamptz
);

create table private.venue_card_apple_registrations (
  card_id uuid not null references private.venue_cards(public_id) on delete cascade,
  device_hash text not null check (device_hash ~ '^[0-9a-f]{64}$'),
  push_token text not null check (char_length(push_token) between 32 and 512 and push_token ~ '^[0-9a-f]+$'),
  primary key (device_hash, card_id)
);

create index venue_card_apple_registrations_card_idx on private.venue_card_apple_registrations(card_id);
alter table private.venue_cards enable row level security;
alter table private.venue_card_apple_registrations enable row level security;
revoke all on private.venue_cards, private.venue_card_apple_registrations from public, anon, authenticated;
revoke all on sequence private.venue_card_revisions from public, anon, authenticated;
grant select, insert, update on private.venue_cards to service_role;
grant select, insert, update, delete on private.venue_card_apple_registrations to service_role;
grant usage on sequence private.venue_card_revisions to service_role;

create function private.venue_card_view(c private.venue_cards, p_organization text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when c.public_id is not null then jsonb_build_object(
    'id', c.public_id, 'organization', p_organization, 'displayName', c.display_name,
    'headline', c.headline, 'phone', c.phone, 'destination', c.destination,
    'color', c.color, 'active', c.active, 'revision', c.revision::text, 'updatedAt', c.updated_at
  ) end;
$$;

create function public.manage_venue_card(p_actor_id uuid, p_venue_id uuid, p_operation text, p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  card private.venue_cards;
  venue public.venues;
  next_revision bigint;
begin
  if not exists (
    select 1 from public.venue_memberships m
      where m.venue_id = p_venue_id and m.profile_id = p_actor_id and m.membership_role in ('owner', 'manager')
  ) then return null; end if;
  select * into venue from public.venues where id = p_venue_id;
  if not found then return null; end if;
  if p_operation = 'read' then
    select * into card from private.venue_cards where venue_id = p_venue_id;
    return jsonb_build_object(
      'card', private.venue_card_view(card, venue.name), 'organization', venue.name,
      'website', venue.website, 'venueSlug', venue.slug,
      'citySlug', (select c.slug from public.cities c where c.id = venue.city_id),
      'googleSynced', coalesce(card.google_revision = card.revision or (not card.active and not card.google_started), true)
    );
  end if;
  if p_operation is distinct from 'save' then return null; end if;
  if jsonb_typeof(p_payload->'active') is distinct from 'boolean' or
    coalesce(p_payload->>'destination', '') !~ '^https://[^/@\s]+' or
    coalesce(p_payload->>'destination', '') ~ '^https://[^/]*@'
    then return jsonb_build_object('error', 'invalid'); end if;

  -- Wallet compares tags across all cards registered to a device. Serialize
  -- these writes so a later tag cannot commit before an earlier one.
  perform pg_advisory_xact_lock(19012, 7);
  select * into card from private.venue_cards where venue_id = p_venue_id;
  if p_payload->>'revision' is distinct from coalesce(card.revision::text, '0')
    then return jsonb_build_object('error', 'conflict'); end if;
  next_revision := nextval('private.venue_card_revisions');

  insert into private.venue_cards as c(venue_id, display_name, headline, phone, destination, color, active, revision)
  values (p_venue_id, p_payload->>'displayName', p_payload->>'headline', p_payload->>'phone',
    p_payload->>'destination', p_payload->>'color', (p_payload->>'active')::boolean, next_revision)
  on conflict (venue_id) do update set
    display_name = excluded.display_name, headline = excluded.headline, phone = excluded.phone,
    destination = excluded.destination, color = excluded.color, active = excluded.active,
    revision = next_revision, updated_at = clock_timestamp()
  returning c.* into card;
  return jsonb_build_object('card', private.venue_card_view(card, venue.name));
end;
$$;

create function public.read_venue_card(p_card_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  -- Server-only join key. Never infer ownership from a display name or URL.
  select private.venue_card_view(c, v.name) || jsonb_build_object('venueId', c.venue_id)
    from private.venue_cards c join public.venues v on v.id = c.venue_id
    where c.public_id = p_card_id;
$$;

create function public.sync_venue_card_google(p_card_id uuid, p_lease uuid, p_operation text, p_revision text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare card private.venue_cards;
begin
  select * into card from private.venue_cards where public_id = p_card_id for update;
  if not found or p_lease is null then return null; end if;
  if p_operation = 'claim' then
    if card.google_lease_until > clock_timestamp() then return jsonb_build_object('state', 'busy'); end if;
    if card.google_revision = card.revision or (not card.active and not card.google_started)
      then return jsonb_build_object('state', 'synced'); end if;
    update private.venue_cards set google_started = true, google_lease = p_lease,
      google_lease_until = clock_timestamp() + interval '45 seconds'
      where public_id = p_card_id;
    return jsonb_build_object('state', 'claimed', 'card',
      private.venue_card_view(card, (select v.name from public.venues v where v.id = card.venue_id)));
  end if;
  if card.google_lease is distinct from p_lease then return jsonb_build_object('state', 'busy'); end if;
  if p_operation = 'finish' and p_revision ~ '^\d{1,18}$' and p_revision::bigint <= card.revision then
    update private.venue_cards
      set google_revision = greatest(google_revision, p_revision::bigint), google_lease = null, google_lease_until = null
      where public_id = p_card_id;
    return jsonb_build_object('state', case when card.revision::text = p_revision then 'synced' else 'stale' end);
  elsif p_operation = 'release' then
    update private.venue_cards set google_lease = null, google_lease_until = null where public_id = p_card_id;
    return jsonb_build_object('state', 'released');
  end if;
  return null;
end;
$$;

create function public.venue_card_apple_registration(p_operation text, p_card_id uuid, p_device_hash text, p_push_token text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare added boolean := false;
begin
  if p_operation = 'register' then
    insert into private.venue_card_apple_registrations(card_id, device_hash, push_token)
    values (p_card_id, p_device_hash, p_push_token) on conflict do nothing returning true into added;
    if coalesce(added,false) = false then
      update private.venue_card_apple_registrations set push_token = p_push_token
      where card_id = p_card_id and device_hash = p_device_hash and push_token is distinct from p_push_token;
    end if;
    return jsonb_build_object('created', coalesce(added,false));
  elsif p_operation = 'unregister' then
    delete from private.venue_card_apple_registrations where card_id = p_card_id and device_hash = p_device_hash;
  elsif p_operation = 'invalid_token' then
    delete from private.venue_card_apple_registrations where card_id = p_card_id and push_token = p_push_token;
  elsif p_operation = 'tokens' then
    return coalesce((select jsonb_agg(distinct push_token) from private.venue_card_apple_registrations
      where card_id = p_card_id),'[]'::jsonb);
  end if;
  return null;
end;
$$;

create function public.venue_card_apple_updates(p_device_hash text, p_since text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when count(*) > 0 then jsonb_build_object(
    'serialNumbers', jsonb_agg(c.public_id order by c.revision), 'lastUpdated', max(c.revision)::text
  ) end
  from private.venue_card_apple_registrations d join private.venue_cards c on c.public_id = d.card_id
  where d.device_hash = p_device_hash and c.revision > coalesce(p_since::bigint, 0);
$$;

revoke all on function private.venue_card_view(private.venue_cards,text),
  public.manage_venue_card(uuid,uuid,text,jsonb), public.read_venue_card(uuid),
  public.sync_venue_card_google(uuid,uuid,text,text), public.venue_card_apple_registration(text,uuid,text,text),
  public.venue_card_apple_updates(text,text) from public, anon, authenticated;
grant execute on function private.venue_card_view(private.venue_cards,text),
  public.manage_venue_card(uuid,uuid,text,jsonb), public.read_venue_card(uuid),
  public.sync_venue_card_google(uuid,uuid,text,text), public.venue_card_apple_registration(text,uuid,text,text),
  public.venue_card_apple_updates(text,text) to service_role;

commit;
