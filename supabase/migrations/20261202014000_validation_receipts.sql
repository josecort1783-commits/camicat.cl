create or replace function public.camicat_validation_order(secret text, operation text, reference text, gateway_token text default null, approval text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 row_data camicat_private.validation_purchases;
 claimed boolean := false;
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
 elsif operation='latest' then
   select * into row_data from camicat_private.validation_purchases
   order by (state <> 'failed') desc,created_at desc limit 1;
 elsif operation='receipt' then
   select * into row_data from camicat_private.validation_purchases where buy_order=reference;
 elsif operation='claim' then
   update camicat_private.validation_purchases set commit_started_at=now()
   where buy_order=reference and token=gateway_token and state='open' and commit_started_at is null
   returning * into row_data;
   claimed := found;
   if not claimed then
     select * into row_data from camicat_private.validation_purchases where buy_order=reference and token=gateway_token;
   end if;
   return to_jsonb(row_data) || jsonb_build_object('commit_claimed',claimed);
 elsif operation='restart' then
   update camicat_private.validation_purchases set state='failed'
   where buy_order=reference and token=gateway_token and state='open'
     and commit_started_at is null
   returning * into row_data;
   if not found then
     select * into row_data from camicat_private.validation_purchases where buy_order=reference and token=gateway_token;
   end if;
 elsif operation='expire' then
   update camicat_private.validation_purchases set state='failed'
   where buy_order=reference and token=gateway_token and state='open'
     and commit_started_at is null and created_at < now()-interval '6 minutes'
   returning * into row_data;
   if not found then
     select * into row_data from camicat_private.validation_purchases where buy_order=reference and token=gateway_token;
   end if;
 elsif operation='release' then
   update camicat_private.validation_purchases set state='failed'
   where buy_order=reference and state='creating' and token is null
   returning * into row_data;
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
