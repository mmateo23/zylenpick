begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); city uuid:=gen_random_uuid();
  manager uuid:=gen_random_uuid(); editor uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  code_a text:=repeat('1',64); token_a text:=repeat('2',64); token_b text:=repeat('3',64);
  config jsonb:='{"palette":"sand","orientation":"portrait","waitingStyle":"gastronomic"}';
  manifest jsonb;
begin
  insert into auth.users(id,email) values(manager,'manager@example.test'),(editor,'editor@example.test'),(other,'other@example.test');
  update public.profiles set role='merchant' where id in (manager,editor,other);
  insert into public.cities(id,slug,name) values(city,'screen-test','Ciudad de prueba');
  insert into public.venues(id,city_id,slug,name,address,cover_url,is_active,is_published)
    values(a,city,'screen-a','Comercio A','A','/screen/photo-a.webp',true,true),
          (b,city,'screen-b','Comercio B','B','/screen/photo-b.webp',true,true);
  insert into public.venue_memberships(venue_id,profile_id,membership_role)
    values(a,manager,'manager'),(a,editor,'editor'),(b,other,'owner');
  assert not has_table_privilege('authenticated','private.venue_screens','SELECT');
  assert not has_function_privilege('anon','public.read_venue_screen(text)','EXECUTE');
  assert not has_function_privilege('authenticated','public.manage_venue_screen(uuid,uuid,text,jsonb)','EXECUTE');
  set local role service_role;
  assert public.manage_venue_screen(manager,a,'read','{}')->'appearance'='null';
  assert public.manage_venue_screen(editor,a,'appearance',jsonb_build_object('revision',0,'appearance',config)) is null;
  assert public.manage_venue_screen(manager,b,'appearance',jsonb_build_object('revision',0,'appearance',config)) is null;
  assert public.manage_venue_screen(manager,a,'appearance','{"revision":0,"appearance":{"palette":"invalid"}}')->>'error'='invalid_appearance';
  assert public.manage_venue_screen(manager,a,'appearance',jsonb_build_object('revision',0,'appearance',config))->>'ok'='true';
  assert public.manage_venue_screen(manager,a,'appearance',jsonb_build_object('revision',0,'appearance',config))->>'error'='conflict';
  assert public.manage_venue_screen(manager,a,'read','{}')->'appearance'=config;
  perform public.manage_venue_screen(manager,a,'pair',jsonb_build_object('hash',code_a));
  assert public.pair_venue_screen(code_a,token_a);
  manifest:=public.read_venue_screen(token_a);
  assert manifest->'appearance'=config and manifest->'waitingImages'='["/screen/photo-a.webp"]';
  assert public.read_venue_screen(token_b) is null;
  perform public.manage_venue_screen(manager,a,'disconnect','{}');
  assert public.read_venue_screen(token_a) is null;
  perform public.manage_venue_screen(manager,a,'pair',jsonb_build_object('hash',code_a));
  assert public.pair_venue_screen(code_a,token_b);
  assert public.read_venue_screen(token_b)->'appearance'=config;
end;
$$;
select 'PASS: Pickya Screen appearance' as result;
rollback;
