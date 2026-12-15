begin;

-- Keep the existing private-link contract while sharing the canonical read/write
-- implementation with the account panel.
create function private.venue_management_view(p_venue_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', v.id, 'name', v.name, 'slug', v.slug,
    'citySlug', c.slug, 'cityName', c.name,
    'isPublished', v.is_active and v.is_published and coalesce(c.is_active, false),
    'pricesVisible', v.prices_visible, 'openingHours', v.opening_hours,
    'manualOpenStatus', v.manual_open_status,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id, 'name', m.name, 'categoryName', m.category_name,
      'imageUrl', m.image_url, 'priceAmount', m.price_amount, 'currency', m.currency,
      'priceDisplayMode', m.price_display_mode, 'priceDisplayText', m.price_display_text,
      'isAvailable', m.is_available, 'isFeatured', m.is_featured
    ) order by m.sort_order, m.name, m.id) from public.menu_items m
      where m.venue_id = p_venue_id and m.capture_status = 'complete'), '[]'::jsonb)
  ) from public.venues v left join public.cities c on c.id = v.city_id
    where v.id = p_venue_id;
$$;

create function private.apply_venue_management_change(p_venue_id uuid, p_change jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare item_id uuid; kind text;
begin
  if jsonb_typeof(p_change) is distinct from 'object' then
    raise exception 'Invalid change' using errcode = '22023';
  end if;
  kind := p_change->>'kind';
  if kind = 'opening' then
    if p_change - array['kind', 'value'] <> '{}'::jsonb
      or not (p_change ? 'value')
      or jsonb_typeof(p_change->'value') not in ('boolean', 'null') then
      raise exception 'Invalid opening state' using errcode = '22023';
    end if;
    update public.venues set manual_open_status = (p_change->>'value')::boolean where id = p_venue_id;
  elsif kind in ('availability', 'featured', 'price') then
    item_id := (p_change->>'itemId')::uuid;
    -- No venue id supplied by the caller is used. Also exclude unpublished captures.
    perform 1 from public.menu_items where id = item_id and venue_id = p_venue_id
      and capture_status = 'complete' for update;
    if not found then raise exception 'Item unavailable' using errcode = '22023'; end if;
    if kind in ('availability', 'featured') then
      if p_change - array['kind', 'itemId', 'value'] <> '{}'::jsonb
        or jsonb_typeof(p_change->'value') is distinct from 'boolean' then
        raise exception 'Invalid item state' using errcode = '22023';
      end if;
      if kind = 'availability' then
        update public.menu_items set is_available = (p_change->>'value')::boolean
          where id = item_id and venue_id = p_venue_id;
      else
        update public.menu_items set is_featured = (p_change->>'value')::boolean
          where id = item_id and venue_id = p_venue_id;
      end if;
    else
      if p_change - array['kind','itemId','mode','amount','text'] <> '{}'::jsonb
        or coalesce(p_change->>'mode', '') not in ('fixed','from','variable','hidden')
        or (p_change ? 'text' and jsonb_typeof(p_change->'text') not in ('string','null'))
        or length(coalesce(p_change->>'text', '')) > 80 then
        raise exception 'Invalid price mode' using errcode = '22023';
      end if;
      if p_change->>'mode' in ('fixed','from') and (
        jsonb_typeof(p_change->'amount') is distinct from 'number'
        or (p_change->>'amount') !~ '^[0-9]+$'
        or (p_change->>'amount')::numeric > 2147483647
      ) then raise exception 'Invalid price amount' using errcode = '22023'; end if;
      update public.menu_items set
        price_display_mode = p_change->>'mode',
        -- A non-numeric mode never resets an existing numeric price to zero.
        price_amount = case when p_change->>'mode' in ('fixed','from')
          then (p_change->>'amount')::integer else price_amount end,
        price_display_text = nullif(btrim(p_change->>'text'), '')
      where id = item_id and venue_id = p_venue_id;
    end if;
  else
    raise exception 'Invalid operation' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.read_venue_management(p_token text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare managed_id uuid;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
  select venue_id into managed_id from private.venue_manage_links where token = p_token for share;
  if managed_id is null then return null; end if;
  return private.venue_management_view(managed_id);
end;
$$;

create or replace function public.update_venue_management(p_token text, p_change jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare managed_id uuid;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
  select venue_id into managed_id from private.venue_manage_links where token = p_token for share;
  if managed_id is null then return null; end if;
  perform private.apply_venue_management_change(managed_id, p_change);
  return private.venue_management_view(managed_id);
end;
$$;

create function public.manage_business_catalogue(p_actor_id uuid, p_venue_id uuid, p_change jsonb default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  day_key text;
  day_value jsonb;
  valid_time constant text := '^(0[0-9]|1[0-9]|2[0-3]):[0-5][0-9]$';
  first_open text;
  first_close text;
  second_open text;
  second_close text;
begin
  -- Same account roles as Card and Screen. Revocation serializes with a pending write.
  perform 1 from public.venue_memberships m join public.profiles p on p.id = m.profile_id
    where m.profile_id = p_actor_id and p.role = 'merchant' and m.venue_id = p_venue_id
      and m.membership_role in ('owner', 'manager') for share of m, p;
  if not found then return null; end if;

  if p_change->>'kind' = 'schedule' then
    day_key := p_change->>'day';
    day_value := p_change->'value';
    if p_change - array['kind','day','value'] <> '{}'::jsonb
      or coalesce(day_key,'') not in ('mon','tue','wed','thu','fri','sat','sun')
      or jsonb_typeof(day_value) is distinct from 'object'
      or day_value - array['isOpen','firstOpen','firstClose','secondOpen','secondClose'] <> '{}'::jsonb
      or jsonb_typeof(day_value->'isOpen') is distinct from 'boolean'
      or exists (select from unnest(array['firstOpen','firstClose','secondOpen','secondClose']) as k
        where jsonb_typeof(day_value->k) is distinct from 'string' or
          (day_value->>k <> '' and day_value->>k !~ valid_time)) then
      raise exception 'Invalid schedule' using errcode = '22023';
    end if;
    first_open := day_value->>'firstOpen';
    first_close := day_value->>'firstClose';
    second_open := day_value->>'secondOpen';
    second_close := day_value->>'secondClose';
    if (day_value->>'isOpen')::boolean and (
      first_open = '' or first_close = '' or first_open = first_close or
      ((second_open <> '' or second_close <> '') and
       (first_open >= first_close or second_open < first_close or second_close = '' or second_close = second_open))
    ) then raise exception 'Invalid schedule interval' using errcode = '22023'; end if;

    -- Apply one day in a single row update, preserving edits made to other days.
    update public.venues set opening_hours = jsonb_set(
      case when jsonb_typeof(opening_hours) = 'object' then opening_hours else '{}'::jsonb end,
      array[day_key], day_value, true) where id = p_venue_id;
  elsif p_change is not null then
    perform private.apply_venue_management_change(p_venue_id, p_change);
  end if;

  return (select private.venue_management_view(v.id) || jsonb_build_object(
    'address', v.address, 'phone', v.phone, 'website', v.website, 'logo', v.logo_url,
    'cover', v.cover_url, 'qr', v.qr_enabled,
    'isPublished', v.is_active and v.is_published and v.capture_status = 'complete' and coalesce(c.is_active,false)
  ) from public.venues v left join public.cities c on c.id=v.city_id where v.id=p_venue_id);
end;
$$;

revoke all on function private.venue_management_view(uuid), private.apply_venue_management_change(uuid,jsonb),
  public.manage_business_catalogue(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function private.venue_management_view(uuid), private.apply_venue_management_change(uuid,jsonb),
  public.manage_business_catalogue(uuid,uuid,jsonb) to service_role;

commit;
