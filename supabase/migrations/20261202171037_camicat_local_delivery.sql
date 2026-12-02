-- Store the confirmed delivery component separately from the server-owned total.
alter table public.camicat_orders add column shipping_fee integer check (shipping_fee between 0 and 2147483647);

create function camicat_private.local_shipping_fee(commune text, region text) returns integer
language sql immutable strict set search_path='' as $$
 select case when
  translate(lower(trim(normalize(commune))), 'áéíóú', 'aeiou') in ('machali','rancagua')
  and regexp_replace(lower(normalize(region)), '[^a-z]', '', 'g') in ('libertadorgeneralbernardoohiggins','ohiggins','regiondeohiggins')
 then 4000 end
$$;
revoke all on function camicat_private.local_shipping_fee(text,text) from public,anon,authenticated;
grant usage on schema camicat_private to service_role;
grant execute on function camicat_private.local_shipping_fee(text,text) to service_role;

create or replace function public.camicat_receive_request(p jsonb) returns public.camicat_orders
 language plpgsql security invoker set search_path='' as $$
declare
 result public.camicat_orders;
 catalog jsonb;
 line jsonb;
 product jsonb;
 snapshot jsonb := '[]';
 qty integer;
 amount bigint := 0;
 fee integer := case when p->>'delivery'='retiro' then 0
  when p->>'delivery'='envio' and length(trim(coalesce(p->'address'->>'street','')))>=4 then camicat_private.local_shipping_fee(p->>'commune',p->>'region')
  else null end;
begin
 perform pg_advisory_xact_lock(81927365);
 select * into result from public.camicat_orders where request_id=(p->>'request_id')::uuid and token_hash=p->>'token_hash';
 if found then
  if p ? 'receipt_token' then perform public.camicat_queue_receipt(jsonb_build_object('id',result.id,'token',p->>'receipt_token')); end if;
  return result;
 end if;
 if (select count(*) from public.camicat_orders where created_at > now()-interval '1 hour')>=80
 or (select count(*) from public.camicat_orders where customer_email=p->>'email' and created_at>now()-interval '1 hour')>=3
 or (select count(*) from public.camicat_orders where rate_key=p->>'rate_key' and created_at>now()-interval '1 hour')>=12 then
   raise exception 'camicat_rate_limit';
 end if;
 if p->>'kind'='catalogo' then
  select products into catalog from public.camicat_public_catalog where id='main';
  for line in select value from jsonb_array_elements(p->'items') loop
   qty := (line->>'quantity')::int;
   select value into product from jsonb_array_elements(catalog) where value->>'id'=line->>'id' and value->'available'='true'::jsonb limit 1;
   if product is null or (product->>'price')::int<1 or qty not between 1 and 20 then raise exception 'camicat_unavailable'; end if;
   amount := amount + (product->>'price')::bigint * qty;
   snapshot := snapshot || jsonb_build_array(jsonb_build_object('id',product->>'id','name',product->>'name','quantity',qty,'price',(product->>'price')::int));
  end loop;
  if jsonb_array_length(snapshot)<1 or amount>2147483647 then raise exception 'camicat_invalid_items'; end if;
 end if;
 insert into public.camicat_orders(request_id,token_hash,rate_key,kind,customer_name,customer_email,delivery,commune,region,items,note,estimate,customer_phone,shipping_address,promotion_code)
 values ((p->>'request_id')::uuid,p->>'token_hash',p->>'rate_key',p->>'kind',p->>'name',p->>'email',p->>'delivery',p->>'commune',p->>'region',snapshot,p->>'note',case when p->>'kind'='catalogo' then (amount-case when p->>'promotion_code'='BIENVENIDA5' then (amount*5+50)/100 else 0 end)::integer end,coalesce(p->>'phone',''),coalesce(p->'address','{}'::jsonb),case when p->>'promotion_code'='BIENVENIDA5' then 'BIENVENIDA5' end)
 returning * into result;
 insert into public.camicat_order_events(order_id,status) values(result.id,'recibido');
 if p->>'kind'='catalogo' and fee is not null and result.estimate::bigint+fee<=2147483647 and not exists(
  select 1 from jsonb_array_elements(snapshot) i left join lateral (select value from public.camicat_catalog c cross join jsonb_array_elements(c.products) where c.id='main' and value->>'id'=i->>'id' limit 1) x on true
  where x.value is null or x.value->'visible' is distinct from 'true'::jsonb or x.value->'available' is distinct from 'true'::jsonb or jsonb_typeof(x.value->'stock') is distinct from 'number' or coalesce((x.value->>'stock')::int,0)<(i->>'quantity')::int
 ) then
  update public.camicat_orders set status='confirmado',total=result.estimate+fee,shipping_fee=fee,next_step=case when fee=0 then 'Retiro en Requínoa. Coordinaremos contigo el punto y el horario.' else 'Despacho local en '||trim(result.commune)||'. Coordinaremos contigo el horario de entrega.' end,updated_at=now() where id=result.id returning * into result;
  insert into public.camicat_order_events(order_id,status,detail) values(result.id,'confirmado',result.next_step);
 end if;
 -- Save the recovery token in the same transaction, independent of provider availability.
 if p ? 'receipt_token' then perform public.camicat_queue_receipt(jsonb_build_object('id',result.id,'token',p->>'receipt_token')); end if;
 return result;
end $$;

create or replace function public.camicat_move_request(p jsonb) returns public.camicat_orders
 language plpgsql security definer set search_path='' as $$
declare
 result public.camicat_orders;
 actor uuid := (p->>'actor')::uuid;
 actor_name text;
 next_status text := p->>'status';
 step text := trim(coalesce(p->>'detail',''));
 reference text := trim(coalesce(p->>'tracking',''));
 amount integer := (p->>'total')::integer;
 previous text;
begin
 select panel_label into actor_name from public.camicat_admin_members where user_id=actor;
 if actor_name is null then raise exception 'camicat_forbidden'; end if;
 select * into result from public.camicat_orders where id=(p->>'id')::uuid for update;
 if not found then raise exception 'camicat_order_missing'; end if;
 previous := result.status;
 if not (case previous
 when 'recibido' then next_status in ('cotizado','confirmado','cancelado')
 when 'cotizado' then next_status in ('confirmado','cancelado')
 when 'confirmado' then next_status in ('preparando','cancelado')
 when 'preparando' then next_status in ('listo','enviado','cancelado')
 when 'listo' then next_status in ('entregado','enviado','cancelado')
 when 'enviado' then next_status='entregado'
 else false end) then raise exception 'camicat_invalid_transition'; end if;
 if next_status in ('cotizado','confirmado') and (coalesce(amount,result.total) is null or length(step)<5) then raise exception 'camicat_need_total'; end if;
 if next_status='listo' and length(step)<5 then raise exception 'camicat_need_pickup'; end if;
 if next_status='enviado' and (result.delivery<>'envio' or length(step)<3 or (length(reference)<3 and camicat_private.local_shipping_fee(result.commune,result.region) is null)) then raise exception 'camicat_need_tracking'; end if;
 update public.camicat_orders set status=next_status,total=case when next_status in ('cotizado','confirmado') then coalesce(amount,result.total) else result.total end,
 delivery=coalesce(p->>'delivery',result.delivery),commune=coalesce(p->>'commune',result.commune),region=coalesce(p->>'region',result.region),shipping_address=coalesce(p->'address',result.shipping_address),next_step=step,tracking=case when next_status='enviado' then reference else result.tracking end,updated_at=now()
  ,shipping_fee=case when next_status in ('cotizado','confirmado') then
 case coalesce(p->>'delivery',result.delivery) when 'retiro' then 0 when 'envio' then case when coalesce(amount,result.total)=result.estimate::bigint+camicat_private.local_shipping_fee(coalesce(p->>'commune',result.commune),coalesce(p->>'region',result.region)) then camicat_private.local_shipping_fee(coalesce(p->>'commune',result.commune),coalesce(p->>'region',result.region)) end end
 else result.shipping_fee end
 where id=result.id returning * into result;
 insert into public.camicat_order_events(order_id,status,detail) values(result.id,next_status,step);
 insert into public.camicat_audit(actor_id,actor_label,action,subject,detail)
 values(actor,actor_name,'pedido_estado',result.public_number,jsonb_build_object('anterior',previous,'nuevo',next_status));
 return result;
end $$;
