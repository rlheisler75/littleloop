-- "Book a demo" requests from littleloop.xyz/daycares.
-- Written only by the demo-request Edge Function (service role); read and updated by littleloop admins.
create table if not exists public.demo_requests (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null,
  center      text not null,
  email       text not null,
  phone       text,
  city        text,
  size        text,
  best_time   text,
  message     text,
  lang        text not null default 'en',
  source      text,
  ip_hash     text,
  status      text not null default 'new' check (status in ('new', 'contacted', 'demo_booked', 'trial', 'paying', 'not_now')),
  notes       text,
  updated_at  timestamptz not null default now()
);

create index if not exists demo_requests_created_idx on public.demo_requests (created_at desc);
create index if not exists demo_requests_ip_idx on public.demo_requests (ip_hash, created_at);

alter table public.demo_requests enable row level security;

drop policy if exists demo_requests_admin_read on public.demo_requests;
create policy demo_requests_admin_read on public.demo_requests
  for select to authenticated using (public.is_admin());

drop policy if exists demo_requests_admin_update on public.demo_requests;
create policy demo_requests_admin_update on public.demo_requests
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Admins may only change the follow-up fields.
revoke update on public.demo_requests from authenticated;
grant select on public.demo_requests to authenticated;
grant update (status, notes, updated_at) on public.demo_requests to authenticated;
