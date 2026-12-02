create or replace function camicat_private.local_shipping_fee(commune text, region text) returns integer
language sql immutable strict set search_path='' as $$
 select case when
  translate(lower(trim(normalize(commune))), 'áéíóúü', 'aeiouu') in ('machali','rancagua')
  and regexp_replace(translate(lower(normalize(region)), 'áéíóúü', 'aeiouu'), '[^a-z]', '', 'g') in ('libertadorgeneralbernardoohiggins','ohiggins','regiondeohiggins')
 then 4000 end
$$;
