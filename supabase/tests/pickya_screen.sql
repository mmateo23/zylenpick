-- Run against an isolated database after applying the Screen migration.
begin;
do $$
declare
  city_id uuid := gen_random_uuid();
  venue_a uuid := gen_random_uuid(); venue_b uuid := gen_random_uuid();
  owner_a uuid := gen_random_uuid(); owner_b uuid := gen_random_uuid(); editor_a uuid := gen_random_uuid();
  product_a uuid := gen_random_uuid(); product_b uuid := gen_random_uuid(); promotion_a uuid := gen_random_uuid();
  code_a text := repeat('a',64); code_b text := repeat('b',64); replacement text := repeat('c',64);
  device_a text := repeat('d',64); device_b text := repeat('e',64);
  snapshot jsonb;
  playlist jsonb;
begin
  insert into auth.users (id, email) values
    (owner_a, owner_a || '@example.test'), (owner_b, owner_b || '@example.test'), (editor_a, editor_a || '@example.test');
  insert into public.profiles(id, role) values (owner_a,'merchant'), (owner_b,'merchant'), (editor_a,'merchant')
    on conflict (id) do update set role = excluded.role;
  insert into public.cities(id, slug, name) values (city_id, 'screen-test-' || city_id, 'Ciudad de prueba');
  insert into public.venues(id, city_id, slug, name, address, cover_url, is_active, is_published, qr_enabled)
    values (venue_a, city_id, 'screen-test-'||venue_a, 'Comercio A', 'Dirección A', '/images/a.png', true, true, true),
           (venue_b, city_id, 'screen-test-'||venue_b, 'Comercio B', 'Dirección B', '/images/b.png', true, true, true);
  insert into public.venue_memberships(profile_id, venue_id, membership_role)
    values (owner_a, venue_a, 'owner'), (owner_b, venue_b, 'manager'), (editor_a, venue_a, 'editor');
  insert into public.menu_items(id, venue_id, name, price_amount, image_url, is_available, capture_status)
    values (product_a, venue_a, 'Producto A', 950, '/images/product-a.png', true, 'complete'),
           (product_b, venue_b, 'Producto B', 950, '/images/product-b.png', true, 'complete');
  insert into public.venue_qr_promotions(id, venue_id, headline, brand_name, description, image_url, is_enabled, ends_at)
    values (promotion_a, venue_a, 'Promoción A', 'Comercio A', 'Contenido autorizado', '/images/promo.png',
      true, clock_timestamp() + interval '1 minute');

  assert not has_table_privilege('authenticated','private.venue_screens','SELECT'), 'No user credential reads';
  assert not has_function_privilege('authenticated','public.manage_venue_screen(uuid,uuid,text,jsonb)','EXECUTE'),
    'Only the server can supply an authenticated actor';
  assert not has_function_privilege('anon','public.pair_venue_screen(text,text)','EXECUTE'), 'No direct pairing';
  assert not has_function_privilege('anon','public.read_venue_screen(text)','EXECUTE'), 'No public manifest';
  assert has_function_privilege('service_role','public.read_venue_screen(text)','EXECUTE'), 'Device API can read';
  assert public.manage_venue_screen(owner_a, venue_b,'read','{}') is null, 'Tenant A cannot read B';
  assert public.manage_venue_screen(editor_a, venue_a,'pair','{}') is null, 'Editor cannot link a device';
  assert public.manage_venue_screen(owner_a, venue_b,'disconnect','{}') is null, 'Tenant A cannot disconnect B';

  snapshot := public.manage_venue_screen(owner_a, venue_a,'read','{}');
  assert jsonb_array_length(snapshot->'sources') = 3 and not snapshot ? 'device_hash', 'Scoped catalogue';
  perform public.manage_venue_screen(owner_a, venue_a,'pair',jsonb_build_object('hash',code_a));
  perform public.manage_venue_screen(owner_b, venue_b,'pair',jsonb_build_object('hash',code_b));
  assert public.pair_venue_screen(code_a, device_a), 'Pair A once';
  assert not public.pair_venue_screen(code_a, device_b), 'Consumed code cannot be reused';
  update private.venue_screens set pairing_expires_at = clock_timestamp() - interval '1 second' where venue_id = venue_b;
  assert not public.pair_venue_screen(code_b, device_b), 'Expired code cannot be used';
  perform public.manage_venue_screen(owner_b, venue_b,'pair',jsonb_build_object('hash',code_b));
  assert public.pair_venue_screen(code_b, device_b), 'B pairs independently';
  assert public.read_venue_screen(device_b)->>'state' = 'paused', 'A new device starts paused';

  snapshot := public.manage_venue_screen(owner_a, venue_a,'save',jsonb_build_object(
    'revision',0,'playlist',jsonb_build_array(jsonb_build_object('sourceId','product:'||product_b,'seconds',8))));
  assert snapshot->>'error' = 'invalid_source', 'Other venues cannot supply content';
  playlist := jsonb_build_array(
    jsonb_build_object('sourceId','product:'||product_a,'seconds',4),
    jsonb_build_object('sourceId','photo:cover','seconds',8),
    jsonb_build_object('sourceId','promotion:'||promotion_a,'seconds',10)
  );
  snapshot := public.manage_venue_screen(owner_a, venue_a,'save',jsonb_build_object('revision',0,'playlist',playlist,
    'startsAt',clock_timestamp()+interval '1 minute'));
  assert (snapshot->>'revision')::int = 1, 'Save increments revision';
  assert public.manage_venue_screen(owner_a, venue_a,'save',jsonb_build_object('revision',0,'playlist',playlist))
    ->>'error' = 'conflict', 'Stale form cannot overwrite saved settings';
  perform public.manage_venue_screen(owner_a, venue_a,'active','{"active":true}');
  assert public.read_venue_screen(device_a)->>'state' = 'scheduled', 'Future schedule is enforced';
  perform public.manage_venue_screen(owner_a, venue_a,'save',jsonb_build_object('revision',1,'playlist',playlist,
    'endsAt',clock_timestamp()+interval '2 minutes'));
  snapshot := public.read_venue_screen(device_a);
  assert snapshot->>'state' = 'playing' and jsonb_array_length(snapshot->'slides') = 3, 'Plays all selected content';
  assert snapshot->'slides'->0->>'id' = 'product:'||product_a
    and (snapshot->'slides'->0->>'seconds')::int = 4, 'Order and duration preserved';
  assert snapshot->'slides'->2->>'endsAt' is not null, 'Playback enforces source and playlist expiry';
  assert not (snapshot->'slides'->0) ? 'price', 'Internal and unused fields omitted';

  update public.menu_items set is_available = false where id = product_a;
  update public.venue_qr_promotions set ends_at = clock_timestamp()-interval '1 second' where id = promotion_a;
  snapshot := public.read_venue_screen(device_a);
  assert jsonb_array_length(snapshot->'slides') = 1 and snapshot->'slides'->0->>'id' = 'photo:cover',
    'Paused catalogue items and expired promotions are removed';
  update public.venues set is_published = false where id = venue_a;
  assert jsonb_array_length(public.read_venue_screen(device_a)->'slides') = 0, 'Unpublished venues have no content';
  update public.venues set is_published = true where id = venue_a;
  perform public.manage_venue_screen(owner_a, venue_a,'active','{"active":false}');
  assert public.read_venue_screen(device_a)->>'state' = 'paused', 'Remote pause';
  perform public.manage_venue_screen(owner_a, venue_a,'pair',jsonb_build_object('hash',replacement));
  assert public.pair_venue_screen(replacement, repeat('f',64)), 'Replacement pairing';
  assert public.read_venue_screen(device_a) is null, 'Previous device revoked';
  assert public.read_venue_screen(repeat('f',64))->>'state' = 'paused', 'Replacement keeps the configuration';
  perform public.manage_venue_screen(owner_a, venue_a,'disconnect','{}');
  assert public.read_venue_screen(repeat('f',64)) is null, 'Remote unlink revokes the device';
  assert public.read_venue_screen(device_b)->>'state' = 'paused', 'Operations on A leave B unchanged';
end;
$$;
select 'PASS: Pickya Screen' as result;
rollback;
