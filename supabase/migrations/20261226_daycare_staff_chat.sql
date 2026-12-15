-- Staff-to-staff messaging inside a daycare (Robert, 2026-12-15: roadmap #2, phase 5C).
-- Everyone on staff can use it, including the cook and housekeeper (is_facility_member).
--   kind 'all'    one "All staff" chat per daycare; everyone active on staff is in it automatically
--   kind 'direct' two people
--   kind 'group'  named group; anyone on staff can start one and add people
-- Only the people in a chat can read it (directors included: they don't see other people's direct messages).
-- Leaving the staff (status no longer 'active') ends access to every chat.
-- Tables are read-only to clients; every write is a function below.

create table if not exists public.daycare_staff_chats (
  id              uuid primary key default gen_random_uuid(),
  facility_id     uuid not null references public.facilities(id) on delete cascade,
  kind            text not null check (kind in ('all', 'direct', 'group')),
  name            text check (name is null or length(trim(name)) between 1 and 60),
  direct_key      text,                                  -- 'smaller-uuid:larger-uuid' for direct chats
  created_by      uuid,
  last_message_at timestamptz,
  last_sender_id  uuid,
  last_preview    text,
  created_at      timestamptz not null default now()
);
create unique index if not exists daycare_staff_chats_all    on public.daycare_staff_chats (facility_id) where kind = 'all';
create unique index if not exists daycare_staff_chats_direct on public.daycare_staff_chats (facility_id, direct_key) where kind = 'direct';

create table if not exists public.daycare_staff_chat_members (
  chat_id      uuid not null references public.daycare_staff_chats(id) on delete cascade,
  user_id      uuid not null,
  last_seen_at timestamptz,
  added_at     timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index if not exists daycare_staff_chat_members_user on public.daycare_staff_chat_members (user_id);

create table if not exists public.daycare_staff_chat_messages (
  id          uuid primary key default gen_random_uuid(),
  chat_id     uuid not null references public.daycare_staff_chats(id) on delete cascade,
  sender_id   uuid not null,
  sender_name text not null,
  body        text not null check (length(trim(body)) between 1 and 4000),
  removed_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists daycare_staff_chat_messages_chat on public.daycare_staff_chat_messages (chat_id, created_at);

-- Can the signed-in user use this chat?
create or replace function public.staff_chat_ok(p_chat uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from daycare_staff_chats c
     where c.id = p_chat and is_facility_member(c.facility_id)
       and (c.kind = 'all' or exists (select 1 from daycare_staff_chat_members m where m.chat_id = c.id and m.user_id = auth.uid())))
$$;
revoke all on function public.staff_chat_ok(uuid) from public, anon;
grant execute on function public.staff_chat_ok(uuid) to authenticated;

-- Display name of a staff member at a daycare
create or replace function public.staff_chat_name(p_facility uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(s.name), ''), split_part(s.email, '@', 1), 'Staff')
    from facility_staff s where s.facility_id = p_facility and s.user_id = p_user
   order by (s.status = 'active') desc limit 1
$$;
revoke all on function public.staff_chat_name(uuid, uuid) from public, anon;

alter table public.daycare_staff_chats         enable row level security;
alter table public.daycare_staff_chat_members  enable row level security;
alter table public.daycare_staff_chat_messages enable row level security;

drop policy if exists "staff chats: read" on public.daycare_staff_chats;
create policy "staff chats: read" on public.daycare_staff_chats for select to authenticated using (staff_chat_ok(id));
drop policy if exists "staff chat members: read" on public.daycare_staff_chat_members;
create policy "staff chat members: read" on public.daycare_staff_chat_members for select to authenticated using (staff_chat_ok(chat_id));
drop policy if exists "staff chat messages: read" on public.daycare_staff_chat_messages;
create policy "staff chat messages: read" on public.daycare_staff_chat_messages for select to authenticated using (staff_chat_ok(chat_id));

revoke insert, update, delete on public.daycare_staff_chats, public.daycare_staff_chat_members, public.daycare_staff_chat_messages from anon, authenticated;
grant select on public.daycare_staff_chats, public.daycare_staff_chat_members, public.daycare_staff_chat_messages to authenticated;

-- The daycare's "All staff" chat (made the first time anyone opens it)
create or replace function public.staff_chat_all(p_facility uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_facility_member(p_facility) then raise exception 'You''re not on staff here.' using errcode = '42501'; end if;
  insert into daycare_staff_chats (facility_id, kind, name) values (p_facility, 'all', 'All staff')
    on conflict (facility_id) where kind = 'all' do nothing;
  select id into v_id from daycare_staff_chats where facility_id = p_facility and kind = 'all';
  return v_id;
end $$;

-- Open (or start) a direct chat with another active staff member
create or replace function public.staff_chat_direct(p_facility uuid, p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_key text; v_id uuid;
begin
  if not is_facility_member(p_facility) then raise exception 'You''re not on staff here.' using errcode = '42501'; end if;
  if p_user is null or p_user = auth.uid() then raise exception 'Pick someone else to message.'; end if;
  if not exists (select 1 from facility_staff where facility_id = p_facility and user_id = p_user and status = 'active') then
    raise exception 'That person isn''t on staff here.';
  end if;
  v_key := least(auth.uid()::text, p_user::text) || ':' || greatest(auth.uid()::text, p_user::text);
  insert into daycare_staff_chats (facility_id, kind, direct_key, created_by) values (p_facility, 'direct', v_key, auth.uid())
    on conflict (facility_id, direct_key) where kind = 'direct' do nothing;
  select id into v_id from daycare_staff_chats where facility_id = p_facility and kind = 'direct' and direct_key = v_key;
  insert into daycare_staff_chat_members (chat_id, user_id) values (v_id, auth.uid()), (v_id, p_user) on conflict do nothing;
  return v_id;
end $$;

-- Start a named group with the chosen staff (the starter is always in it)
create or replace function public.staff_chat_group(p_facility uuid, p_name text, p_members uuid[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_name text := trim(coalesce(p_name, ''));
begin
  if not is_facility_member(p_facility) then raise exception 'You''re not on staff here.' using errcode = '42501'; end if;
  if length(v_name) = 0 then raise exception 'Give the group a name.'; end if;
  if length(v_name) > 60 then raise exception 'Keep the group name to 60 characters.'; end if;
  if coalesce(array_length(p_members, 1), 0) = 0 then raise exception 'Add at least one person.'; end if;
  insert into daycare_staff_chats (facility_id, kind, name, created_by) values (p_facility, 'group', v_name, auth.uid()) returning id into v_id;
  insert into daycare_staff_chat_members (chat_id, user_id)
    select v_id, s.user_id from facility_staff s
     where s.facility_id = p_facility and s.status = 'active' and s.user_id is not null
       and (s.user_id = any(p_members) or s.user_id = auth.uid())
    on conflict do nothing;
  return v_id;
end $$;

-- Add people to a group (anyone in it can)
create or replace function public.staff_chat_add(p_chat uuid, p_members uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare c daycare_staff_chats;
begin
  select * into c from daycare_staff_chats where id = p_chat;
  if c.id is null or c.kind <> 'group' or not staff_chat_ok(p_chat) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into daycare_staff_chat_members (chat_id, user_id)
    select p_chat, s.user_id from facility_staff s
     where s.facility_id = c.facility_id and s.status = 'active' and s.user_id = any(p_members)
    on conflict do nothing;
end $$;

-- Rename a group (anyone in it can)
create or replace function public.staff_chat_rename(p_chat uuid, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare v_name text := trim(coalesce(p_name, ''));
begin
  if not exists (select 1 from daycare_staff_chats where id = p_chat and kind = 'group') or not staff_chat_ok(p_chat) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if length(v_name) = 0 or length(v_name) > 60 then raise exception 'Use a name of 1 to 60 characters.'; end if;
  update daycare_staff_chats set name = v_name where id = p_chat;
end $$;

-- Leave a group
create or replace function public.staff_chat_leave(p_chat uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from daycare_staff_chats where id = p_chat and kind = 'group') then
    raise exception 'You can only leave a group.';
  end if;
  delete from daycare_staff_chat_members where chat_id = p_chat and user_id = auth.uid();
end $$;

-- Send a message
create or replace function public.staff_chat_send(p_chat uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare c daycare_staff_chats; v_body text := trim(coalesce(p_body, '')); v_id uuid; v_name text;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into c from daycare_staff_chats where id = p_chat;
  if c.id is null or not staff_chat_ok(p_chat) then raise exception 'You can''t post in this chat.' using errcode = '42501'; end if;
  if length(v_body) = 0 then raise exception 'Type a message first.'; end if;
  if length(v_body) > 4000 then raise exception 'That message is too long (4,000 characters at most).'; end if;
  if (select count(*) from daycare_staff_chat_messages where sender_id = auth.uid() and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'Slow down a little and try again in a minute.';
  end if;
  v_name := left(staff_chat_name(c.facility_id, auth.uid()), 80);
  insert into daycare_staff_chat_messages (chat_id, sender_id, sender_name, body) values (p_chat, auth.uid(), v_name, v_body) returning id into v_id;
  update daycare_staff_chats set last_message_at = now(), last_sender_id = auth.uid(), last_preview = left(v_body, 140) where id = p_chat;
  insert into daycare_staff_chat_members (chat_id, user_id, last_seen_at) values (p_chat, auth.uid(), now())
    on conflict (chat_id, user_id) do update set last_seen_at = now();
  return v_id;
end $$;

-- Remove your own message (it stays as "message removed"); a director or office can remove any
create or replace function public.staff_chat_remove(p_message uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m daycare_staff_chat_messages; v_fac uuid;
begin
  select * into m from daycare_staff_chat_messages where id = p_message;
  select facility_id into v_fac from daycare_staff_chats where id = m.chat_id;
  if m.id is null or not staff_chat_ok(m.chat_id) or not (m.sender_id = auth.uid() or is_facility_manager(v_fac)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update daycare_staff_chat_messages set removed_at = now(), body = '(removed)' where id = p_message and removed_at is null;
end $$;

-- Mark a chat read (also clears its unread bell)
create or replace function public.staff_chat_seen(p_chat uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not staff_chat_ok(p_chat) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into daycare_staff_chat_members (chat_id, user_id, last_seen_at) values (p_chat, auth.uid(), now())
    on conflict (chat_id, user_id) do update set last_seen_at = now();
  update notifications set read = true
   where user_id = auth.uid() and type = 'daycare_staff_chat' and not read and data->>'chat_id' = p_chat::text;
end $$;

-- Unread chats for the signed-in user at a daycare (for the tab badge)
create or replace function public.staff_chat_unread(p_facility uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::int from daycare_staff_chats c
    left join daycare_staff_chat_members m on m.chat_id = c.id and m.user_id = auth.uid()
   where c.facility_id = p_facility and is_facility_member(p_facility)
     and (c.kind = 'all' or m.user_id is not null)
     and c.last_message_at is not null and c.last_sender_id <> auth.uid()
     and (m.last_seen_at is null or m.last_seen_at < c.last_message_at)
$$;

-- Bell for each person in the chat (one unread bell per chat at a time, so a busy chat doesn't flood the bell)
create or replace function public.staff_chat_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare c daycare_staff_chats; v_title text;
begin
  select * into c from daycare_staff_chats where id = new.chat_id;
  v_title := case c.kind when 'direct' then '💬 ' || new.sender_name
                         else '💬 ' || coalesce(c.name, 'Staff chat') || ': ' || new.sender_name end;
  insert into notifications (user_id, type, title, body, read, data)
  select r.user_id, 'daycare_staff_chat', left(v_title, 120), left(new.body, 200), false,
         jsonb_build_object('chat_id', c.id, 'facility_id', c.facility_id)
    from (
      select s.user_id from facility_staff s
       where c.kind = 'all' and s.facility_id = c.facility_id and s.status = 'active' and s.user_id is not null
      union
      select m.user_id from daycare_staff_chat_members m
        join facility_staff s on s.user_id = m.user_id and s.facility_id = c.facility_id and s.status = 'active'
       where c.kind <> 'all' and m.chat_id = c.id
    ) r
   where r.user_id <> new.sender_id
     and not exists (select 1 from notifications n where n.user_id = r.user_id and n.type = 'daycare_staff_chat'
                       and not n.read and n.data->>'chat_id' = c.id::text);
  return new;
end $$;
drop trigger if exists trg_staff_chat_notify on public.daycare_staff_chat_messages;
create trigger trg_staff_chat_notify after insert on public.daycare_staff_chat_messages
  for each row execute function public.staff_chat_notify();

do $$ declare f text; begin
  foreach f in array array['staff_chat_all(uuid)', 'staff_chat_direct(uuid, uuid)', 'staff_chat_group(uuid, text, uuid[])',
    'staff_chat_add(uuid, uuid[])', 'staff_chat_rename(uuid, text)', 'staff_chat_leave(uuid)', 'staff_chat_send(uuid, text)',
    'staff_chat_remove(uuid)', 'staff_chat_seen(uuid)', 'staff_chat_unread(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.staff_chat_notify() from public, anon, authenticated;
