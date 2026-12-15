-- Disposable or isolated database only.
begin;
do $$
declare
  city uuid := gen_random_uuid(); local_a uuid := gen_random_uuid(); local_b uuid := gen_random_uuid();
  owner_a uuid := gen_random_uuid(); manager_a uuid := gen_random_uuid(); editor_a uuid := gen_random_uuid();
  user_b uuid := gen_random_uuid(); dish_a uuid := gen_random_uuid(); dish_b uuid := gen_random_uuid();
  link text := repeat('a',64);
  week_day constant jsonb := '{"isOpen":true,"firstOpen":"19:30","firstClose":"01:00","secondOpen":"","secondClose":""}';
  change jsonb; result jsonb;
begin
  insert into auth.users(id,email) select value, value || '@example.test'
    from unnest(array[owner_a,manager_a,editor_a,user_b]) as value;
  insert into public.profiles(id,role) select value, 'merchant'
    from unnest(array[owner_a,manager_a,editor_a,user_b]) as value on conflict(id) do update set role=excluded.role;
  insert into public.cities(id,slug,name) values (city,'city-test-'||city,'Ciudad aislada');
  insert into public.venues(id,city_id,slug,name,address,prices_visible,is_published,capture_status)
    values (local_a,city,'a-'||local_a,'Comercio A','A',false,false,'complete'),
           (local_b,city,'b-'||local_b,'Comercio B','B',true,true,'complete');
  insert into public.venue_memberships(venue_id,profile_id,membership_role)
    values (local_a,owner_a,'owner'),(local_a,manager_a,'manager'),(local_a,editor_a,'editor'),(local_b,user_b,'owner');
  insert into public.menu_items(id,venue_id,name,price_amount,is_available,capture_status)
    values (dish_a,local_a,'Plato A',500,false,'complete'),(dish_b,local_b,'Plato B',600,true,'complete');
  insert into private.venue_manage_links(venue_id,token) values(local_a,link);
  assert not has_function_privilege('authenticated','public.manage_business_catalogue(uuid,uuid,jsonb)','EXECUTE');
  assert not has_function_privilege('anon','public.manage_business_catalogue(uuid,uuid,jsonb)','EXECUTE');
  assert not has_function_privilege('authenticated','private.apply_venue_management_change(uuid,jsonb)','EXECUTE');
  change := jsonb_build_object('kind','schedule','day','mon','value',week_day);
  set local role service_role;
  assert public.manage_business_catalogue(editor_a,local_a,null) is null;
  assert public.manage_business_catalogue(owner_a,local_b,null) is null;
  assert public.manage_business_catalogue(user_b,local_a,change) is null;
  assert public.manage_business_catalogue(owner_a,local_a,null)#>>'{items,0,isAvailable}' = 'false';
  assert public.manage_business_catalogue(owner_a,local_a,null)->>'isPublished' = 'false';
  assert public.manage_business_catalogue(manager_a,local_a,change)#>'{openingHours,mon}' = week_day;
  assert public.manage_business_catalogue(owner_a,local_a,change || '{"day":"tue"}')#>'{openingHours,mon}' = week_day;
  assert public.read_venue_management(link)#>'{openingHours,tue}' = week_day;
  result := public.manage_business_catalogue(manager_a,local_a,jsonb_build_object('kind','price','itemId',dish_a,'mode','fixed','amount',875,'text',null));
  assert result#>>'{items,0,priceAmount}' = '875' and result->>'pricesVisible' = 'false';
  assert public.update_venue_management(link,jsonb_build_object('kind','availability','itemId',dish_a,'value',true))#>>'{items,0,isAvailable}' = 'true';
  begin
    perform public.manage_business_catalogue(owner_a,local_a,jsonb_build_object('kind','availability','itemId',dish_b,'value',false));
    raise exception 'Another venue item was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_venue_management(link,change);
    raise exception 'Private bearer link acquired schedule access';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.manage_business_catalogue(owner_a,local_a,jsonb_set(change,'{value,firstOpen}','"25:00"'));
    raise exception 'Invalid schedule was accepted';
  exception when invalid_parameter_value then null;
  end;
  reset role;
  delete from public.venue_memberships where venue_id=local_a and profile_id=manager_a;
  set local role service_role;
  assert public.manage_business_catalogue(manager_a,local_a,change) is null;
  reset role;
end;
$$;
select 'Pickya Business Catalogue SQL OK' as result;
rollback;
