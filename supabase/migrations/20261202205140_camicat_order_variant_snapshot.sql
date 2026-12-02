-- Keep the chosen catalog option on every new order, independent of later catalog edits.
-- The existing outbox takes a snapshot of the order, so payment and delivery notices
-- use the same trusted product details without touching queued or historical messages.
create or replace function public.camicat_snapshot_order_variants()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
 if new.kind <> 'catalogo' or jsonb_typeof(new.items) <> 'array' then return new; end if;
 select coalesce(jsonb_agg(
  (line.item - 'groupName' - 'colorName') || jsonb_strip_nulls(jsonb_build_object('groupName', product.item->'groupName', 'colorName', product.item->'colorName'))
  order by line.position
 ), '[]'::jsonb) into new.items
 from jsonb_array_elements(new.items) with ordinality as line(item, position)
 left join lateral (
  select p.item
  from public.camicat_public_catalog catalog
  cross join lateral jsonb_array_elements(catalog.products) as p(item)
  where catalog.id = 'main' and p.item->>'id' = line.item->>'id'
   and p.item->>'name' = line.item->>'name'
  limit 1
 ) product on true;
 return new;
end;
$$;

revoke all on function public.camicat_snapshot_order_variants() from public, anon, authenticated;
create trigger camicat_order_snapshot_variants
before insert on public.camicat_orders
for each row execute function public.camicat_snapshot_order_variants();
