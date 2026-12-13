alter table public.map_places
  add column marker_image_url text,
  add column marker_image_enabled boolean,
  add constraint map_places_marker_image_required
    check (marker_image_enabled is not true or nullif(btrim(marker_image_url), '') is not null);

comment on column public.map_places.marker_image_enabled is
  'NULL preserves the legacy landmark default. False keeps a saved image hidden.';
