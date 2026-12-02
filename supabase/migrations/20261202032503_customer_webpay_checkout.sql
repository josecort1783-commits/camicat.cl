-- Customer payments are separate from the one-off $50 technical validation.
alter table public.camicat_orders
 add column payment_status text not null default 'unpaid' check(payment_status in ('unpaid','pending','paid','review')),
 add column paid_at timestamptz,
 add column customer_phone text not null default '',
 add column shipping_address jsonb not null default '{}',
 add column promotion_code text;

create table camicat_private.checkout_access(id boolean primary key check(id),digest text not null);
alter table camicat_private.checkout_access enable row level security;
revoke all on camicat_private.checkout_access from public,anon,authenticated;
create table public.camicat_payment_attempts(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.camicat_orders(id),
 buy_order text not null unique,
 session_id uuid not null default gen_random_uuid(),
 token text unique,
 mode text not null default 'production' check(mode='production'),
 amount integer not null check(amount>0 and amount<=99999999),
 state text not null default 'creating' check(state in ('creating','open','verifying','paid','failed','cancelled','review')),
 approval_code text,
 payment_type text,
 installments integer,
 commit_started_at timestamptz,
 paid_at timestamptz,
 created_at timestamptz not null default now()
);
alter table public.camicat_payment_attempts enable row level security;
revoke all on public.camicat_payment_attempts from public,anon,authenticated;
grant select on public.camicat_payment_attempts to service_role;
create unique index camicat_one_active_payment on public.camicat_payment_attempts(order_id) where state in ('creating','open','verifying','paid','review');
create index camicat_payment_created_idx on public.camicat_payment_attempts(created_at desc);

create function public.camicat_checkout_order(secret text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 o public.camicat_orders; a public.camicat_payment_attempts; op text:=p->>'operation'; claimed boolean:=false; created boolean:=false;
 catalog jsonb; line jsonb; product jsonb; held integer; remaining integer; revised jsonb; token text;
begin
 if not exists(select 1 from camicat_private.checkout_access x where x.id and x.digest=encode(sha256(convert_to(secret,'UTF8')),'hex')) then raise insufficient_privilege; end if;
 if op in ('status','start') then
  select * into o from public.camicat_orders where token_hash=p->>'hash' for update;
  if not found then raise exception 'camicat_order_missing'; end if;
  select * into a from public.camicat_payment_attempts where order_id=o.id order by created_at desc,id desc limit 1;
  if op='start' and o.payment_status<>'paid' then
   if o.status<>'confirmado' or o.total is null or o.total<1 or o.delivery='por_definir' or length(o.next_step)<5 then raise exception 'camicat_need_confirmation'; end if;
   if (a.state='creating' and a.token is null and a.created_at<now()-interval '5 minutes') or (a.state='open' and a.commit_started_at is null and a.created_at<now()-interval '30 minutes') then
    update public.camicat_payment_attempts set state='failed' where id=a.id; a.id:=null;
   end if;
   if a.id is null or a.state in ('failed','cancelled') then
    if (select count(*) from public.camicat_payment_attempts where order_id=o.id and created_at>now()-interval '1 hour')>=8 then raise exception 'camicat_rate_limit'; end if;
    -- Serialize known inventory across simultaneous customers. Null stock remains owner-confirmed.
    if o.kind='catalogo' then
     select products into catalog from public.camicat_catalog where id='main' for update;
     for line in select value from jsonb_array_elements(o.items) loop
      select value into product from jsonb_array_elements(catalog) where
       (value->>'id'=line->>'id' or (line->>'id' is null and value->>'name'=line->>'name')) and value->'available'='true'::jsonb and value->'visible'='true'::jsonb limit 1;
      if product is null then raise exception 'camicat_unavailable'; end if;
      if jsonb_typeof(product->'stock')='number' then
       select coalesce(sum((l->>'quantity')::int),0)::int into held from public.camicat_payment_attempts pa
        join public.camicat_orders other on other.id=pa.order_id cross join jsonb_array_elements(other.items) l
        where pa.state in ('creating','open','verifying','review') and not(pa.state='open' and pa.created_at<now()-interval '30 minutes') and not(pa.state='creating' and pa.token is null and pa.created_at<now()-interval '5 minutes') and (l->>'id'=product->>'id' or (l->>'id' is null and l->>'name'=product->>'name'));
       if (product->>'stock')::int-held<(line->>'quantity')::int then raise exception 'camicat_unavailable'; end if;
      end if;
     end loop;
    end if;
    insert into public.camicat_payment_attempts(order_id,buy_order,amount) values(o.id,'CP'||encode(extensions.gen_random_bytes(10),'hex'),o.total) returning * into a; created:=true;
    update public.camicat_orders set payment_status='pending' where id=o.id returning * into o;
   end if;
  end if;
 else
  select order_id into a.order_id from public.camicat_payment_attempts where buy_order=p->>'reference';
  if a.order_id is null then raise exception 'camicat_order_missing'; end if;
  select * into o from public.camicat_orders where id=a.order_id for update;
  select * into a from public.camicat_payment_attempts where buy_order=p->>'reference' for update;
  if op not in ('attach','release','receipt') and a.token is distinct from p->>'token' then raise exception 'camicat_order_missing'; end if;
  if op='attach' then
   if a.state='creating' and a.token is null and (p->>'token') ~ '^[a-fA-F0-9]{64}$' then
    update public.camicat_payment_attempts set token=p->>'token',state='open' where id=a.id returning * into a;
   end if;
  elsif op='claim' then
   if a.state='open' and a.commit_started_at is null and a.created_at>now()-interval '30 minutes' and o.status='confirmado' and o.total=a.amount then
    update public.camicat_payment_attempts set state='verifying',commit_started_at=now() where id=a.id returning * into a; claimed:=true;
   end if;
  elsif op='paid' then
   if a.state<>'paid' then
    if a.state not in ('open','verifying','review') or (p->>'amount')::int<>a.amount or coalesce(p->>'approval','')='' then raise exception 'camicat_invalid_payment'; end if;
    update public.camicat_payment_attempts set state='paid',approval_code=left(p->>'approval',30),payment_type=left(p->>'paymentType',10),installments=(p->>'installments')::int,paid_at=now() where id=a.id returning * into a;
    update public.camicat_orders set payment_status='paid',paid_at=a.paid_at,updated_at=now() where id=o.id returning * into o;
    if o.kind='catalogo' then
     select products into catalog from public.camicat_catalog where id='main' for update;
     revised:='[]'::jsonb;
     for product in select value from jsonb_array_elements(catalog) loop
      select value into line from jsonb_array_elements(o.items) where value->>'id'=product->>'id' or (value->>'id' is null and value->>'name'=product->>'name') limit 1;
      if line is not null and jsonb_typeof(product->'stock')='number' then
       remaining:=greatest(0,(product->>'stock')::int-(line->>'quantity')::int);
       product:=jsonb_set(product,'{stock}',to_jsonb(remaining));
      end if;
      revised:=revised||jsonb_build_array(product);
     end loop;
     if revised is distinct from catalog then update public.camicat_catalog set products=revised where id='main'; end if;
    end if;
    insert into public.camicat_order_events(order_id,status,detail) values(o.id,'pago_confirmado','Pago aprobado por Webpay. Comenzamos a preparar tu pedido.');
    insert into public.camicat_audit(actor_label,action,subject,detail) values('Webpay','pago_confirmado',o.public_number,jsonb_build_object('monto',a.amount,'orden',a.buy_order));
   end if;
  elsif op in ('failed','cancelled','restart') then
   if a.state='open' and a.commit_started_at is null or (op='failed' and a.state='verifying') then
    update public.camicat_payment_attempts set state=case when op='failed' then 'failed' else 'cancelled' end where id=a.id returning * into a;
    update public.camicat_orders set payment_status='unpaid' where id=o.id and payment_status<>'paid' returning * into o;
   end if;
  elsif op='release' then
   if a.state='creating' and a.token is null then
    update public.camicat_payment_attempts set state='failed' where id=a.id returning * into a;
    update public.camicat_orders set payment_status='unpaid' where id=o.id and payment_status<>'paid' returning * into o;
   end if;
  elsif op not in ('lookup','receipt') then raise exception 'camicat_invalid_operation'; end if;
 end if;
 select n.tracking_token into token from public.camicat_order_notifications n where n.order_id=o.id and n.kind='customer_receipt' limit 1;
 return jsonb_build_object('order',to_jsonb(o),'attempt',case when a.id is not null then to_jsonb(a) else null end,'claimed',claimed,'created',created,'trackingToken',token);
end $$;
revoke all on function public.camicat_checkout_order(text,jsonb) from public,anon,authenticated;
-- An unguessable server-only key is mandatory even though the RPC uses the publishable project key.
grant execute on function public.camicat_checkout_order(text,jsonb) to anon;

create function camicat_private.guard_order_payment_changes() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('cotizado','confirmado') and coalesce(new.total,0)<1 then raise exception 'camicat_need_total';end if;
 if (new.total is distinct from old.total or new.delivery is distinct from old.delivery or new.shipping_address is distinct from old.shipping_address) and exists(select 1 from public.camicat_payment_attempts where order_id=old.id and state in ('creating','open','verifying','paid','review')) then raise exception 'camicat_payment_locked'; end if;
 if new.status is distinct from old.status then
  if new.status in ('preparando','listo','enviado','entregado') and new.payment_status<>'paid' then raise exception 'camicat_payment_required'; end if;
  if new.status='cancelado' and (new.payment_status='paid' or exists(select 1 from public.camicat_payment_attempts where order_id=old.id and state in ('verifying','review'))) then raise exception 'camicat_payment_review'; end if;
  if new.status='cancelado' then update public.camicat_payment_attempts set state='cancelled' where order_id=old.id and state in ('creating','open');new.payment_status:='unpaid';end if;
 end if;
 return new;
end $$;
revoke all on function camicat_private.guard_order_payment_changes() from public,anon,authenticated;
create trigger camicat_guard_order_payment before update on public.camicat_orders for each row execute function camicat_private.guard_order_payment_changes();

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
begin
 perform pg_advisory_xact_lock(81927365);
 select * into result from public.camicat_orders where request_id=(p->>'request_id')::uuid and token_hash=p->>'token_hash';
 if found then if result.token_hash<>p->>'token_hash' then raise exception 'camicat_order_missing';end if;return result;end if;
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
 if p->>'kind'='catalogo' and p->>'delivery'='retiro' and not exists(
  select 1 from jsonb_array_elements(snapshot) i left join lateral (select value from public.camicat_catalog c cross join jsonb_array_elements(c.products) where c.id='main' and value->>'id'=i->>'id' limit 1) x on true
  where x.value is null or jsonb_typeof(x.value->'stock')<>'number' or coalesce((x.value->>'stock')::int,0)<(i->>'quantity')::int
 ) then
  update public.camicat_orders set status='confirmado',total=result.estimate,next_step='Retiro en Requínoa. Coordinaremos contigo el punto y el horario.',updated_at=now() where id=result.id returning * into result;
  insert into public.camicat_order_events(order_id,status,detail) values(result.id,'confirmado',result.next_step);
 end if;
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
 if next_status='enviado' and (length(reference)<3 or length(step)<3) then raise exception 'camicat_need_tracking'; end if;
 update public.camicat_orders set status=next_status,total=case when next_status in ('cotizado','confirmado') then coalesce(amount,result.total) else result.total end,
 delivery=coalesce(p->>'delivery',result.delivery),commune=coalesce(p->>'commune',result.commune),region=coalesce(p->>'region',result.region),shipping_address=coalesce(p->'address',result.shipping_address),next_step=step,tracking=case when next_status='enviado' then reference else result.tracking end,updated_at=now()
 where id=result.id returning * into result;
 insert into public.camicat_order_events(order_id,status,detail) values(result.id,next_status,step);
 insert into public.camicat_audit(actor_id,actor_label,action,subject,detail)
 values(actor,actor_name,'pedido_estado',result.public_number,jsonb_build_object('anterior',previous,'nuevo',next_status));
 return result;
end $$;
