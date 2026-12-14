create table public.dkc_mail_settings (key text primary key, value text not null);
alter table public.dkc_mail_settings enable row level security;
revoke all on public.dkc_mail_settings from public, anon, authenticated;
grant select on public.dkc_mail_settings to service_role;