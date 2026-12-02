-- The Edge notifier must verify a payment with its service role, while still requiring the server-only ledger key.
grant execute on function public.camicat_checkout_order(text,jsonb) to service_role;

create or replace function camicat_private.guard_order_payment_changes() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('cotizado','confirmado') and coalesce(new.total,0)<1 then raise exception 'camicat_need_total';end if;
 if (new.total is distinct from old.total or new.delivery is distinct from old.delivery or new.shipping_address is distinct from old.shipping_address or new.commune is distinct from old.commune or new.region is distinct from old.region) and exists(select 1 from public.camicat_payment_attempts where order_id=old.id and state in ('creating','open','verifying','paid','review')) then raise exception 'camicat_payment_locked'; end if;
 if new.status is distinct from old.status then
  if new.status in ('preparando','listo','enviado','entregado') and new.payment_status<>'paid' then raise exception 'camicat_payment_required'; end if;
  if new.status='cancelado' and (new.payment_status='paid' or exists(select 1 from public.camicat_payment_attempts where order_id=old.id and state in ('verifying','review'))) then raise exception 'camicat_payment_review'; end if;
  if new.status='cancelado' then update public.camicat_payment_attempts set state='cancelled' where order_id=old.id and state in ('creating','open');new.payment_status:='unpaid';end if;
 end if;
 return new;
end $$;
