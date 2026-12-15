-- Acceptance test for the separate, unapproved menu policy proposal. Isolated DB only.
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); person uuid:=gen_random_uuid();
  changed integer; level text;
begin
  insert into auth.users(id,email) values(person,person||'@example.test');
  update public.profiles set role='merchant' where id=person;
  insert into public.venues(id,slug,name,address) values (a,'a-'||a,'Local','A'),(b,'b-'||b,'Local','B');
  insert into public.menu_items(venue_id,name,price_amount) values(a,'A',100),(b,'B',100);
  perform set_config('request.jwt.claim.sub',person::text,true);
  foreach level in array array['owner','manager','editor','none'] loop
    delete from public.venue_memberships where profile_id=person;
    if level <> 'none' then
      insert into public.venue_memberships(profile_id,venue_id,membership_role) values(person,a,level);
    end if;
    set local role authenticated;
    assert auth.uid()=person;
    update public.menu_items set price_amount=150 where venue_id=a;
    get diagnostics changed = row_count;
    assert changed = case when level in ('owner','manager') then 1 else 0 end, 'Unexpected menu access for '||level;
    update public.menu_items set price_amount=160 where venue_id=b;
    get diagnostics changed = row_count;
    assert changed=0, 'Tenant separation';
    reset role;
  end loop;
end;
$$;
select 'PASS: Pickya Business RLS' as result;
rollback;
