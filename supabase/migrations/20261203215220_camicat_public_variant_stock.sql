-- Publish the configured stock of visible, available catalog variants.
CREATE OR REPLACE FUNCTION camicat_private.public_products(items jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object('id',item->'id','name',item->'name','price',item->'price','category',item->'category','description',item->'description','image',item->'image','visible',true,'stock',case when (item->>'available')::boolean then item->'stock' else null end,'available',(item->>'available')::boolean and coalesce((item->>'stock')::numeric>0,true))
 ||coalesce((select jsonb_object_agg(f.key,f.value) from jsonb_each(item) f where f.key in ('referencePrice','groupName','colorName','tag','featured','material','dimensions','variants','care','delivery','productType','gallery','photoFrame','source')),'{}'::jsonb) order by ord),'[]'::jsonb)
 from jsonb_array_elements(items) with ordinality as t(item,ord) where item->'visible'='true'::jsonb;
$function$;

-- Use the existing publish trigger to refresh the public view and its revision.
update public.camicat_catalog set products=products where id='main';
