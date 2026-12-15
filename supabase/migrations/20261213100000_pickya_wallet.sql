begin;

-- City configuration only. Business cards retain their existing canonical table.
create sequence private.city_wallet_pass_revisions;
create table private.city_wallet_passes (
  city_id uuid primary key references public.cities(id) on delete cascade,
  public_id uuid not null unique default gen_random_uuid(),
  headline text not null default '' check (char_length(headline) <= 64),
  color text not null default '#741314' check (color in ('#741314', '#24110E', '#263F35', '#273A55')),
  active boolean not null default false,
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default now()
);

alter table private.city_wallet_passes enable row level security;
revoke all on private.city_wallet_passes from public, anon, authenticated;
revoke all on sequence private.city_wallet_pass_revisions from public, anon, authenticated;
grant select, insert, update on private.city_wallet_passes to service_role;
grant usage on sequence private.city_wallet_pass_revisions to service_role;

-- Resolve the public city identity on read. Credentials and device IDs are absent from this projection.
create function public.read_city_wallet_pass(p_pass_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', p.public_id, 'revision', p.revision::text, 'product', 'pass',
    'organization', 'Pickyalo', 'name', 'Pickyalo ' || c.name,
    'headline', p.headline, 'color', p.color, 'active', p.active and c.is_active,
    'destination', '/zonas/' || c.slug, 'logo', '/icons/pickyalo-icon-192.png',
    'image', case when p.active and c.is_active then c.hero_image_url end
  )
  from private.city_wallet_passes p join public.cities c on c.id = p.city_id
  where p.public_id = p_pass_id;
$$;

-- Server-side provisioning. Reject stale edits and do not rotate the public ID.
create function public.write_city_wallet_pass(p_city_id uuid, p_revision text, p_headline text, p_color text, p_active boolean)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  current_pass private.city_wallet_passes;
  next_revision bigint;
begin
  if p_city_id is null or p_revision is null or p_revision !~ '^\d{1,18}$'
    or p_headline is null or char_length(p_headline) > 64
    or p_color is null or p_color not in ('#741314', '#24110E', '#263F35', '#273A55')
    or p_active is null then
    return jsonb_build_object('error', 'invalid');
  end if;
  -- Serializes creation and updates, including writes targeting a city with no pass yet.
  perform pg_advisory_xact_lock(19012, 8);
  if not exists (select 1 from public.cities where id = p_city_id and (is_active or not p_active)) then
    return jsonb_build_object('error', 'city_unavailable');
  end if;
  select * into current_pass from private.city_wallet_passes where city_id = p_city_id;
  if p_revision is distinct from coalesce(current_pass.revision::text, '0') then
    return jsonb_build_object('error', 'conflict');
  end if;
  next_revision := nextval('private.city_wallet_pass_revisions');
  insert into private.city_wallet_passes (city_id, headline, color, active, revision)
  values (p_city_id, btrim(p_headline), p_color, p_active, next_revision)
  on conflict (city_id) do update set
    headline = excluded.headline, color = excluded.color, active = excluded.active,
    revision = next_revision, updated_at = clock_timestamp()
  returning * into current_pass;
  return public.read_city_wallet_pass(current_pass.public_id);
end;
$$;

revoke all on function public.read_city_wallet_pass(uuid),
  public.write_city_wallet_pass(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.read_city_wallet_pass(uuid),
  public.write_city_wallet_pass(uuid, text, text, text, boolean) to service_role;

-- Public imagery for both providers' projections and the Studio, resolved from the
-- existing venue. No merchant setting, permission or legacy RPC signature changes.
create or replace function private.venue_card_view(c private.venue_cards, p_organization text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when c.public_id is not null then jsonb_build_object(
    'id', c.public_id, 'organization', p_organization, 'displayName', c.display_name,
    'headline', c.headline, 'phone', c.phone, 'destination', c.destination,
    'color', c.color, 'active', c.active, 'revision', c.revision::text, 'updatedAt', c.updated_at
  ) end || case when c.active then coalesce((
    select jsonb_build_object('walletLogo', v.logo_url, 'walletImage', v.cover_url)
    from public.venues v join public.cities city on city.id = v.city_id
    where v.id = c.venue_id and v.is_active and v.is_published and v.capture_status = 'complete' and city.is_active
  ), '{}'::jsonb) else '{}'::jsonb end;
$$;

commit;
