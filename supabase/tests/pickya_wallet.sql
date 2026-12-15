begin;

insert into public.cities (id, name, slug, hero_image_url)
values ('10000000-0000-4000-8000-000000000001', 'Ciudad A', 'wallet-a', '/images/a.webp'),
       ('10000000-0000-4000-8000-000000000002', 'Ciudad B', 'wallet-b', null);

set local role service_role;
do $$
declare
  a jsonb;
  b jsonb;
  saved jsonb;
begin
  a := public.write_city_wallet_pass('10000000-0000-4000-8000-000000000001','0','Cultura','#741314',true);
  b := public.write_city_wallet_pass('10000000-0000-4000-8000-000000000002','0','Sabores','#24110E',true);
  if a->>'id' is null or b->>'id' is null or a->>'id' = b->>'id'
    or a->>'destination' is distinct from '/zonas/wallet-a'
    or a->>'image' is distinct from '/images/a.webp'
    or b->>'image' is not null then
    raise exception 'Passes must reuse the correct city and remain independent';
  end if;
  saved := public.write_city_wallet_pass('10000000-0000-4000-8000-000000000001',a->>'revision','Nuevo texto','#741314',false);
  if saved->>'id' is distinct from a->>'id' or (saved->>'active')::boolean is distinct from false
    or saved->>'revision' = a->>'revision' or saved->>'image' is not null then
    raise exception 'Update must preserve serial, increment revision and withdraw media';
  end if;
  if public.write_city_wallet_pass('10000000-0000-4000-8000-000000000001', a->>'revision','Antiguo','#741314',true)->>'error'
    is distinct from 'conflict' then raise exception 'Stale edit was accepted'; end if;
  if public.read_city_wallet_pass((b->>'id')::uuid) is distinct from b then raise exception 'Other pass was modified'; end if;
end;
$$;
reset role;

update public.cities set is_active = false where slug = 'wallet-b';

set local role service_role;
do $$
begin
  if exists (select from private.city_wallet_passes p join public.cities c on c.id=p.city_id
    where c.slug = 'wallet-b' and (public.read_city_wallet_pass(p.public_id)->>'active')::boolean)
    then raise exception 'Inactive city exposed an active pass'; end if;
end;
$$;
reset role;

do $$
declare role_name text;
begin
  if not (select relrowsecurity from pg_class where oid = 'private.city_wallet_passes'::regclass)
    then raise exception 'RLS must be enabled'; end if;
  foreach role_name in array array['anon','authenticated'] loop
    if has_schema_privilege(role_name, 'private', 'USAGE')
      or has_table_privilege(role_name, 'private.city_wallet_passes', 'SELECT')
      or has_table_privilege(role_name, 'private.city_wallet_passes', 'INSERT')
      or has_function_privilege(role_name, 'public.read_city_wallet_pass(uuid)', 'EXECUTE')
      or has_function_privilege(role_name, 'public.write_city_wallet_pass(uuid,text,text,text,boolean)', 'EXECUTE') then
      raise exception 'Role % has unexpected access', role_name;
    end if;
  end loop;
end;
$$;

do $$
declare
  merchant uuid := gen_random_uuid();
  venue uuid := gen_random_uuid();
  saved jsonb;
  card_id uuid;
begin
  insert into auth.users(id, email) values (merchant, merchant || '@example.test');
  insert into public.profiles(id, role) values (merchant, 'merchant')
    on conflict (id) do update set role = excluded.role;
  insert into public.venues(id, city_id, name, slug, is_active, is_published, capture_status, cover_url, logo_url)
    select venue, id, 'Comercio Wallet A', 'wallet-local-a', true, true, 'complete', '/images/a.png', '/images/logo.png'
    from public.cities where slug = 'wallet-a';
  insert into public.venue_memberships(venue_id, profile_id, membership_role) values (venue, merchant, 'owner');
  set local role service_role;
  saved := public.manage_venue_card(merchant, venue, 'save',
    '{"displayName":"Comercio Wallet A","headline":"","phone":"","destination":"https://example.test/","color":"#741314","active":true,"revision":"0"}')->'card';
  card_id := (saved->>'id')::uuid;
  if card_id is null or saved->>'walletImage' is distinct from '/images/a.png'
    or saved->>'walletLogo' is distinct from '/images/logo.png' then
    raise exception 'Card must reuse venue media through its existing relation';
  end if;
  reset role;
  update public.venues set is_published = false where id = venue;
  set local role service_role;
  if public.read_venue_card(card_id)->>'walletImage' is not null then
    raise exception 'Unpublished venue media exposed';
  end if;
end;
$$;
reset role;

select 'Pickya Wallet SQL OK' as result;
rollback;
