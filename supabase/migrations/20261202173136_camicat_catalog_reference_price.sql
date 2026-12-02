-- Display-only reference values never participate in checkout.
CREATE OR REPLACE FUNCTION camicat_private.valid_products(items jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare item jsonb;ids text[]:='{}';photo jsonb;key text;maximum int;frame jsonb;
begin
 if jsonb_typeof(items)<>'array' or jsonb_array_length(items)>300 then return false;end if;
 for item in select value from jsonb_array_elements(items) loop
  if jsonb_typeof(item)<>'object' or not(item ?& array['id','name','price','category','description','image','available','visible','stock']) or coalesce(item->>'id','')!~'^[a-z][a-z0-9-]{0,99}$' or item->>'id'=any(ids) then return false;end if;
  ids:=array_append(ids,item->>'id');
  if jsonb_typeof(item->'name')<>'string' or length(trim(item->>'name'))<2 or length(item->>'name')>90 then return false;end if;
  if jsonb_typeof(item->'price')<>'number' or (item->>'price')::numeric<0 or (item->>'price')::numeric>99999999 or mod((item->>'price')::numeric,1)<>0 then return false;end if;
  if coalesce(item->>'category','') not in ('Aros','Collares','Pulseras','Otros') then return false;end if;
  if jsonb_typeof(item->'description')<>'string' or length(item->>'description')>600 or jsonb_typeof(item->'image')<>'string' or not camicat_private.valid_product_image(item->>'image') then return false;end if;
  if jsonb_typeof(item->'available')<>'boolean' or jsonb_typeof(item->'visible')<>'boolean' then return false;end if;
  if item->'stock'<>'null'::jsonb and (jsonb_typeof(item->'stock')<>'number' or (item->>'stock')::numeric<0 or (item->>'stock')::numeric>99999 or mod((item->>'stock')::numeric,1)<>0) then return false;end if;
  if item?'referencePrice' and (jsonb_typeof(item->'referencePrice')<>'number' or (item->>'referencePrice')::numeric<1 or (item->>'referencePrice')::numeric>99999999 or mod((item->>'referencePrice')::numeric,1)<>0) then return false;end if;
  if item?'featured' and jsonb_typeof(item->'featured')<>'boolean' then return false;end if;
  for key,maximum in select * from (values('groupName',90),('colorName',60),('material',180),('dimensions',120),('variants',180),('care',300),('delivery',180)) as f(k,m) loop
   if item?key and (jsonb_typeof(item->key)<>'string' or length(item->>key)>maximum) then return false;end if;
  end loop;
  if item?'gallery' then
   if jsonb_typeof(item->'gallery')<>'array' or jsonb_array_length(item->'gallery')>8 then return false;end if;
   for photo in select value from jsonb_array_elements(item->'gallery') loop
    if jsonb_typeof(photo)<>'string' or not camicat_private.valid_product_image(photo#>>'{}') then return false;end if;
   end loop;
  end if;
  if item?'photoFrame' then
   frame:=item->'photoFrame';if jsonb_typeof(frame)<>'object' or not(frame?&array['x','y','zoom']) then return false;end if;
   if jsonb_typeof(frame->'x')<>'number' or jsonb_typeof(frame->'y')<>'number' or jsonb_typeof(frame->'zoom')<>'number' then return false;end if;
   if (frame->>'x')::numeric not between 0 and 100 or (frame->>'y')::numeric not between 0 and 100 or (frame->>'zoom')::numeric not between 1 and 2 then return false;end if;
  end if;
 end loop;
 return true;
exception when others then return false;
end $function$;

CREATE OR REPLACE FUNCTION camicat_private.public_products(items jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_agg(jsonb_build_object('id',item->'id','name',item->'name','price',item->'price','category',item->'category','description',item->'description','image',item->'image','visible',true,'stock',null,'available',(item->>'available')::boolean and coalesce((item->>'stock')::numeric>0,true))
 ||coalesce((select jsonb_object_agg(f.key,f.value) from jsonb_each(item) f where f.key in ('referencePrice','groupName','colorName','tag','featured','material','dimensions','variants','care','delivery','productType','gallery','photoFrame','source')),'{}'::jsonb) order by ord),'[]'::jsonb)
 from jsonb_array_elements(items) with ordinality as t(item,ord) where item->'visible'='true'::jsonb;
$function$;
