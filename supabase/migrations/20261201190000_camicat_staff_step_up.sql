-- Limit this guard to the signed-in user's factors and CamiCat operations.
create function camicat_private.staff_factor_satisfied() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    coalesce(auth.jwt()->>'aal', '') = 'aal2' or not exists (
      select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified'
    )
  )
$$;
revoke all on function camicat_private.staff_factor_satisfied() from public, anon;
grant execute on function camicat_private.staff_factor_satisfied() to authenticated;
create policy catalog_factor on public.camicat_catalog as restrictive to authenticated
using ((select camicat_private.staff_factor_satisfied())) with check ((select camicat_private.staff_factor_satisfied()));
create policy history_factor on public.camicat_catalog_history as restrictive for select to authenticated
using ((select camicat_private.staff_factor_satisfied()));
create policy agenda_edit_factor on public.camicat_agenda as restrictive for update to authenticated
using ((select camicat_private.staff_factor_satisfied())) with check ((select camicat_private.staff_factor_satisfied()));
create policy agenda_insert_factor on public.camicat_agenda as restrictive for insert to authenticated
with check ((select camicat_private.staff_factor_satisfied()));
create policy camicat_photo_insert_factor on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'camicat-products' or (select camicat_private.staff_factor_satisfied()));
create policy camicat_photo_delete_factor on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'camicat-products' or (select camicat_private.staff_factor_satisfied()));
