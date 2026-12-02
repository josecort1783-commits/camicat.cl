-- Retry the durable outbox even when nobody keeps the owner panel open.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create function public.camicat_mail_worker_authorized(t bigint,signature text) returns boolean
language sql security definer set search_path='' as $$
 select abs(extract(epoch from clock_timestamp())-t)<120 and signature ~ '^[a-f0-9]{64}$' and exists(
  select 1 from camicat_private.checkout_access x where x.id and signature=encode(extensions.hmac(convert_to('camicat-mail:'||t::text,'UTF8'),convert_to(x.digest,'UTF8'),'sha256'),'hex')
 );
$$;
revoke all on function public.camicat_mail_worker_authorized(bigint,text) from public,anon,authenticated;
grant execute on function public.camicat_mail_worker_authorized(bigint,text) to anon,service_role;
create function camicat_private.dispatch_order_mail() returns bigint
language plpgsql security definer set search_path='' as $$
declare t bigint:=floor(extract(epoch from clock_timestamp()));signature text;
begin
 if not exists(select 1 from public.camicat_order_notifications where state in ('pending','failed','sending') and retry_after<=now()) then return null;end if;
 select encode(extensions.hmac(convert_to('camicat-mail:'||t::text,'UTF8'),convert_to(x.digest,'UTF8'),'sha256'),'hex') into signature from camicat_private.checkout_access x where x.id;
 if signature is null then return null;end if;
 return net.http_post(url:='https://wbqpcunyzvdvhaiduyem.supabase.co/functions/v1/camicat-orders',headers:=jsonb_build_object('Content-Type','application/json','Origin','https://www.camicat.cl','apikey','sb_publishable_cYM7lEnUtR51n2-Gqhv5kQ_TKbRnu_h'),body:=jsonb_build_object('action','mail-worker','timestamp',t,'signature',signature),timeout_milliseconds:=12000);
end $$;
revoke all on function camicat_private.dispatch_order_mail() from public,anon,authenticated;
select cron.schedule('camicat-order-mail-retry','*/2 * * * *','select camicat_private.dispatch_order_mail()');
