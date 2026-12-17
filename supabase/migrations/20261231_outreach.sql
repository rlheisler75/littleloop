-- Daycare outreach (marketing plan: round 1 Jan 6, round 2 Feb 10).
-- Admin imports a contact list (from the state's public licensing list), then the `outreach` edge
-- function sends the email through Resend a batch at a time. Every email has a one-click
-- unsubscribe link (unsub_token); unsubscribed and bounced contacts are never emailed again.

create table if not exists public.outreach_contacts (
  id           uuid primary key default gen_random_uuid(),
  email        text not null,
  first_name   text,
  last_name    text,
  daycare      text,
  type         text,
  county       text,
  city         text,
  phone        text,
  priority     int not null default 0,          -- import order: lower sends first
  status       text not null default 'not_contacted'
               check (status in ('not_contacted','sent','replied','trial','not_interested','unsubscribed','bounced')),
  send_count   int not null default 0,
  sent_at      timestamptz,
  last_error   text,
  notes        text,
  unsub_token  uuid not null default gen_random_uuid(),
  unsubscribed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists outreach_contacts_email_key on public.outreach_contacts (lower(email));
create unique index if not exists outreach_contacts_unsub_key on public.outreach_contacts (unsub_token);
create index if not exists outreach_contacts_queue_idx on public.outreach_contacts (status, priority);

alter table public.outreach_contacts enable row level security;
drop policy if exists outreach_admin_all on public.outreach_contacts;
create policy outreach_admin_all on public.outreach_contacts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.outreach_contacts to authenticated;

-- An unsubscribe can't be undone from the admin screen by accident: only the service (the
-- unsubscribe link) may set or clear unsubscribed, and the token never changes.
create or replace function public.outreach_contacts_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if is_client_request() then
    if tg_op = 'UPDATE' then
      new.unsub_token := old.unsub_token;
      if old.status = 'unsubscribed' then new.status := 'unsubscribed'; new.unsubscribed_at := old.unsubscribed_at; end if;
      if new.status = 'unsubscribed' and old.status <> 'unsubscribed' then new.unsubscribed_at := coalesce(new.unsubscribed_at, now()); end if;
      new.send_count := old.send_count; new.sent_at := old.sent_at;
    else
      new.send_count := 0; new.sent_at := null; new.unsub_token := gen_random_uuid();
      if new.status not in ('not_contacted','not_interested','unsubscribed') then new.status := 'not_contacted'; end if;
    end if;
  end if;
  new.email := lower(trim(new.email));
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_outreach_contacts_guard on public.outreach_contacts;
create trigger trg_outreach_contacts_guard before insert or update on public.outreach_contacts
  for each row execute function public.outreach_contacts_guard();
