create index if not exists dkc_entries_driver_id_idx on public.dkc_entries (driver_id);

alter table public.dkc_entries
  drop constraint dkc_entries_driver_id_fkey,
  add constraint dkc_entries_driver_id_fkey
    foreign key (driver_id) references public.dkc_drivers (id) on delete cascade;
