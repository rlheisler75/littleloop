-- Parents the daycare invited who haven't made a login yet (members.status = 'pending') are still
-- the family's parents: list them as pickup people and count them as "parent" at check-out.
-- They can't have a kiosk PIN until they have a login (or the family lists them as a pickup contact).

create or replace function public.daycare_pickup_kind(p_family uuid, p_name text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when p_name is null or trim(p_name) = '' then null
    when exists (select 1 from members m where m.family_id = p_family and m.status in ('active', 'pending')
                  and m.role in ('admin', 'member', 'pickup') and lower(trim(m.name)) = lower(trim(p_name))) then 'parent'
    when exists (select 1 from family_contacts c where c.family_id = p_family and c.kind in ('guardian', 'pickup')
                  and lower(trim(c.name)) = lower(trim(p_name))) then 'approved'
    else 'other' end
$$;
revoke all on function public.daycare_pickup_kind(uuid, text) from public, anon;

drop function if exists public.daycare_pickup_people(uuid, uuid);
create function public.daycare_pickup_people(p_facility uuid, p_family uuid)
returns table (kind text, ref uuid, name text, relation text, phone text, has_pin boolean)
language sql stable security definer set search_path = public as $$
  select case when m.user_id is null then 'invited' else 'member' end,
         coalesce(m.user_id, m.id), m.name,
         initcap(m.role::text) || case when m.user_id is null then ' (no login yet)' else '' end, null::text,
         m.user_id is not null and exists (select 1 from daycare_kiosk_pins k where k.facility_id = p_facility and k.member_user_id = m.user_id)
    from members m
   where m.family_id = p_family and m.status in ('active', 'pending') and m.role in ('admin', 'member', 'pickup')
     and trim(coalesce(m.name, '')) <> ''
     and (is_facility_staff_for_family(p_facility, p_family) or is_family_parent(p_family))
  union all
  select 'contact', c.id, c.name, coalesce(nullif(c.relation, ''), initcap(c.kind)), c.phone,
         exists (select 1 from daycare_kiosk_pins k where k.facility_id = p_facility and k.contact_id = c.id)
    from family_contacts c
   where c.family_id = p_family and c.kind in ('guardian', 'pickup') and trim(coalesce(c.name, '')) <> ''
     and (is_facility_staff_for_family(p_facility, p_family) or is_family_parent(p_family))
$$;
revoke all on function public.daycare_pickup_people(uuid, uuid) from public, anon;
grant execute on function public.daycare_pickup_people(uuid, uuid) to authenticated;

-- The kiosk and parent phone check-in record who did it as 'kiosk' / 'parent'.
alter table public.checkins drop constraint if exists checkins_checked_by_role_check;
alter table public.checkins add constraint checkins_checked_by_role_check
  check (checked_by_role = any (array['sitter', 'admin', 'member', 'pickup', 'staff', 'kiosk', 'parent']));
