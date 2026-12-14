create table public.dkc_championship_rounds (event_id uuid primary key references public.dkc_events(id), season text not null, scores jsonb not null);
alter table public.dkc_championship_rounds enable row level security;
revoke all on public.dkc_championship_rounds from anon, authenticated;
grant select,insert,update on public.dkc_championship_rounds to service_role;