-- Run against an isolated database after applying the Card migration.
begin;
do $$
declare
  city_id uuid := gen_random_uuid();
  venue_a uuid := gen_random_uuid(); venue_b uuid := gen_random_uuid();
  owner_a uuid := gen_random_uuid(); owner_b uuid := gen_random_uuid(); editor_a uuid := gen_random_uuid();
  device_a text := repeat('a',64); device_b text := repeat('b',64); push_token text := repeat('c',64);
  lease_a uuid := gen_random_uuid(); lease_b uuid := gen_random_uuid();
  settings jsonb := '{"displayName":"Contacto","headline":"Comercio","phone":"","destination":"https://example.test/","color":"#741314","active":true,"revision":"0"}';
  card_a jsonb; card_b jsonb; edited_a jsonb; updates jsonb;
  id_a uuid; id_b uuid;
begin
  insert into auth.users (id, email) values
    (owner_a, owner_a || '@example.test'), (owner_b, owner_b || '@example.test'), (editor_a, editor_a || '@example.test');
  insert into public.profiles(id, role) values (owner_a,'merchant'), (owner_b,'merchant'), (editor_a,'merchant')
    on conflict (id) do update set role = excluded.role;
  insert into public.cities(id, slug, name) values (city_id, 'card-test-' || city_id, 'Ciudad de prueba');
  insert into public.venues(id, city_id, slug, name, address, cover_url)
    values (venue_a, city_id, 'card-test-'||venue_a, 'Comercio A', 'Dirección A', '/images/a.png'),
           (venue_b, city_id, 'card-test-'||venue_b, 'Comercio B', 'Dirección B', '/images/b.png');
  insert into public.venue_memberships(profile_id, venue_id, membership_role)
    values (owner_a, venue_a, 'owner'), (owner_b, venue_b, 'manager'), (editor_a, venue_a, 'editor');

  assert not has_table_privilege('authenticated','private.venue_cards','SELECT'), 'Cards stay private';
  assert not has_table_privilege('authenticated','private.venue_card_apple_registrations','SELECT'), 'Push tokens stay private';
  assert not has_function_privilege('authenticated','public.manage_venue_card(uuid,uuid,text,jsonb)','EXECUTE'),
    'Only the server can supply an authenticated actor';
  assert not has_function_privilege('anon','public.read_venue_card(uuid)','EXECUTE'), 'No public RPC';
  assert not has_function_privilege('anon','public.venue_card_apple_updates(text,text)','EXECUTE'), 'Updates are server-only';
  assert has_function_privilege('service_role','public.read_venue_card(uuid)','EXECUTE'), 'Public page can use its server client';
  assert public.manage_venue_card(owner_b, venue_a, 'read', '{}') is null, 'Tenant B cannot read A';
  assert public.manage_venue_card(editor_a, venue_a, 'save', settings) is null, 'Editors cannot publish cards';
  assert public.manage_venue_card(owner_a, venue_b, 'save', settings) is null, 'Tenant A cannot write B';

  set local role service_role;
  card_a := public.manage_venue_card(owner_a, venue_a, 'save', settings)->'card';
  card_b := public.manage_venue_card(owner_b, venue_b, 'save', settings)->'card';
  id_a := (card_a->>'id')::uuid;
  id_b := (card_b->>'id')::uuid;
  assert id_a is not null and id_a <> id_b, 'Create one independent public ID per venue';
  assert public.read_venue_card(id_a)->>'venueId' = venue_a::text, 'Exact venue relation';
  assert public.read_venue_card(id_b)->>'venueId' = venue_b::text, 'Manager scoped to B';
  assert public.manage_venue_card(owner_a, venue_a, 'save', settings)->>'error' = 'conflict', 'Reject stale editors';

  assert (public.venue_card_apple_registration('register', id_a, device_a, push_token)->>'created')::boolean;
  assert not (public.venue_card_apple_registration('register', id_a, device_a, push_token)->>'created')::boolean;
  perform public.venue_card_apple_registration('register', id_b, device_b, push_token);
  updates := public.venue_card_apple_updates(device_a, null);
  assert updates->'serialNumbers' = jsonb_build_array(id_a), 'Devices only receive their registered cards';
  assert public.venue_card_apple_updates(device_a, updates->>'lastUpdated') is null, 'No changes after current tag';

  assert public.sync_venue_card_google(id_a, lease_a, 'claim', null)->>'state' = 'claimed';
  assert public.sync_venue_card_google(id_a, lease_b, 'claim', null)->>'state' = 'busy';
  edited_a := public.manage_venue_card(owner_a, venue_a, 'save',
    settings || jsonb_build_object('revision', card_a->>'revision', 'active', false))->'card';
  assert edited_a->>'id' = card_a->>'id' and edited_a->'active' = 'false'::jsonb, 'Disable the same pass';
  assert public.read_venue_card(id_a)->>'active' = 'false', 'Deactivation persists';
  assert public.venue_card_apple_updates(device_a, updates->>'lastUpdated')->>'lastUpdated' = edited_a->>'revision',
    'Apple can retrieve the disabled revision';
  assert public.sync_venue_card_google(id_a, lease_a, 'finish', card_a->>'revision')->>'state' = 'stale',
    'A newer revision remains unsynchronized';
  assert public.sync_venue_card_google(id_a, lease_b, 'claim', null)->>'state' = 'claimed', 'Sync disables issued passes';
  assert public.sync_venue_card_google(id_a, lease_b, 'finish', edited_a->>'revision')->>'state' = 'synced';
  perform public.venue_card_apple_registration('unregister', id_a, device_a, null);
  assert public.venue_card_apple_updates(device_a, null) is null, 'Unregistered devices stop receiving updates';
end;
$$;
select 'Pickya Card SQL passed' as result;
rollback;
