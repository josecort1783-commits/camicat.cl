create table camicat_private.validation_access (id boolean primary key check(id), digest text not null);
create table camicat_private.validation_purchases (
  buy_order text primary key, session_id uuid not null, token text unique,
  amount integer not null default 50 check(amount=50),
  product text not null default 'Validación Webpay',
  state text not null default 'creating' check(state in ('creating','open','paid','failed')),
  approval_code text, created_at timestamptz not null default now()
);
alter table camicat_private.validation_purchases enable row level security;
alter table camicat_private.validation_access enable row level security;
revoke all on camicat_private.validation_purchases, camicat_private.validation_access from public,anon,authenticated;
create unique index camicat_one_validation on camicat_private.validation_purchases ((true)) where state <> 'failed';
create function public.camicat_validation_order(secret text, operation text, reference text, gateway_token text default null, approval text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare row_data camicat_private.validation_purchases;
begin
 if not exists (select 1 from camicat_private.validation_access a where a.id and a.digest=encode(sha256(convert_to(secret,'UTF8')),'hex')) then
   raise insufficient_privilege;
 end if;
 if operation='start' then
   perform pg_advisory_xact_lock(58419108);
   update camicat_private.validation_purchases set state='failed' where state='creating' and token is null and created_at < now()-interval '5 minutes';
   select * into row_data from camicat_private.validation_purchases where state <> 'failed';
   if not found then
     insert into camicat_private.validation_purchases(buy_order,session_id) values(reference,gen_random_uuid()) returning * into row_data;
   end if;
 elsif operation='attach' then
   update camicat_private.validation_purchases set token=gateway_token,state='open' where buy_order=reference and state='creating' returning * into row_data;
 elsif operation in ('paid','failed') then
   update camicat_private.validation_purchases set state=operation,approval_code=approval where buy_order=reference and token=gateway_token and state='open';
   select * into row_data from camicat_private.validation_purchases where buy_order=reference and token=gateway_token;
 elsif operation='lookup' then
   select * into row_data from camicat_private.validation_purchases where token=gateway_token and buy_order=reference;
 else raise exception 'Unknown operation'; end if;
 return to_jsonb(row_data);
end $$;
revoke all on function public.camicat_validation_order(text,text,text,text,text) from public,authenticated;
grant execute on function public.camicat_validation_order(text,text,text,text,text) to anon;
