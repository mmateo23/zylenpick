alter table public.map_places
  add column gallery_image_urls text[],
  add constraint map_places_gallery_limit
    check (cardinality(gallery_image_urls) <= 5);

comment on column public.map_places.gallery_image_urls is
  'Ordered gallery after the cover. NULL means legacy Scout photos may still be imported.';

-- Import only Scout files that belong to their original place and actually exist.
with captured_galleries as (
  select places.id,
    array_agg(
      left(places.cover_image_url, -length('cover.webp')) || split_part(objects.name, '/', 3)
      order by objects.name
    ) as photos
  from public.map_places places
  join storage.objects objects on objects.bucket_id = 'pickyalo-media'
    and objects.name like ('map-places/' || places.id || '/detalle-%')
    and split_part(objects.name, '/', 3) ~ '^detalle-[1-5]\.webp$'
    and array_length(string_to_array(objects.name, '/'), 1) = 3
  where places.capture_method = 'scout' and places.gallery_image_urls is null
    and right(places.cover_image_url, length('/map-places/' || places.id || '/cover.webp'))
      = ('/map-places/' || places.id || '/cover.webp')
  group by places.id
)
update public.map_places places set gallery_image_urls = captured_galleries.photos
from captured_galleries
where places.id = captured_galleries.id and places.gallery_image_urls is null;
