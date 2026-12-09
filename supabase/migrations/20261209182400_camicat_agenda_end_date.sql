alter table public.camicat_agenda
  add column ends_on date,
  add constraint camicat_agenda_valid_range check (
    ends_on is null or (
      starts_on is not null and ends_on >= starts_on and ends_on <= date '2100-12-31'
    )
  );

grant insert (ends_on), update (ends_on) on public.camicat_agenda to authenticated;

alter policy camicat_agenda_public_read on public.camicat_agenda
  using (published and (
    starts_on is null or coalesce(ends_on, starts_on) >= (now() at time zone 'America/Santiago')::date
  ));
