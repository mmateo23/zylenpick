-- Isolated tests only. Admin allowlisting is an application concern, never a membership.
begin;
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  employee uuid := gen_random_uuid(); outsider uuid := gen_random_uuid();
  product uuid := gen_random_uuid(); link text := encode(uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()),'hex');
begin
  insert into auth.users(id,email) values(employee,employee||'@example.test'),(outsider,outsider||'@example.test');
  update public.profiles set role='merchant' where id in (employee,outsider);
  insert into public.venues(id,slug,name,address) values (a,'a-'||a,'Local','A'),(b,'b-'||b,'Local','B');
  insert into public.menu_items(id,venue_id,name,price_amount,capture_status) values(product,b,'Producto B',100,'complete');
  insert into private.venue_manage_links(venue_id,token) values(a,link);
  assert not has_table_privilege('authenticated','public.venue_memberships','INSERT,UPDATE,DELETE');
  assert not has_function_privilege('authenticated','public.update_venue_management(text,jsonb)','EXECUTE');
  insert into public.venue_memberships(profile_id,venue_id,membership_role) values(employee,a,'manager');
  set local role service_role;
  assert public.manage_venue_card(employee,a,'read','{}') is not null;
  assert public.manage_venue_screen(employee,a,'read','{}') is not null;
  assert public.manage_venue_screen(employee,b,'read','{}') is null;
  assert public.manage_venue_card(outsider,a,'read','{}') is null;
  assert public.manage_venue_screen(outsider,a,'pair','{}') is null;
  assert public.read_venue_management(link)->>'id'=a::text;
  assert public.update_venue_management(link,'{"kind":"opening","value":true}')->>'manualOpenStatus'='true';
  begin
    perform public.update_venue_management(link,jsonb_build_object('kind','availability','itemId',product,'value',false));
    raise exception 'Unrelated product accepted';
  exception when invalid_parameter_value then null;
  end;
  assert (select is_available from public.menu_items where id=product);
  reset role;
  update public.venue_memberships set membership_role='editor' where profile_id=employee;
  assert public.manage_venue_screen(employee,a,'read','{}') is null;
  assert public.manage_venue_card(employee,a,'read','{}') is null;
  update public.venue_memberships set membership_role='owner' where profile_id=employee;
  assert public.manage_venue_card(employee,a,'read','{}') is not null;
  delete from public.venue_memberships where profile_id=employee;
  assert public.manage_venue_card(employee,a,'save','{}') is null;
  assert public.manage_venue_screen(employee,a,'disconnect','{}') is null;
  assert public.read_venue_management(link) is not null, 'Independent private access';
  delete from private.venue_manage_links where venue_id=a;
  assert public.read_venue_management(link) is null;
end;
$$;
select 'PASS: Pickya Business' as result;
rollback;
