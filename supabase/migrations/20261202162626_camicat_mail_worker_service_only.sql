-- The scheduled request reaches the Edge Function, which validates the signature
-- with its service role. Browser roles do not need to call this verifier directly.
revoke execute on function public.camicat_mail_worker_authorized(bigint,text) from public, anon, authenticated;
grant execute on function public.camicat_mail_worker_authorized(bigint,text) to service_role;
