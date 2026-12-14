alter table public.dkc_drivers add column if not exists championship_name_public boolean;
update public.dkc_drivers set championship_name_public=public_listing where championship_name_public is null;
