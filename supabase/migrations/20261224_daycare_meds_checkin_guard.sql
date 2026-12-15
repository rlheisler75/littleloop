-- Medications follow-up (Robert, 2026-12-15: "block it with override"): a dose can't be logged for a
-- time before the medicine was checked in, except by the director or office (who can fix a forgotten
-- check-in). Same function as 20261223_daycare_medications.sql plus that one check.
create or replace function public.daycare_med_doses_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare p daycare_med_permissions; v_day date; v_last timestamptz; v_reason text; v_mgr boolean;
begin
  if tg_op = 'INSERT' then
    select * into p from daycare_med_permissions where id = new.permission_id;
    if p.id is null or not (coalesce(is_facility_childcare_staff(p.facility_id), false) or coalesce(is_admin(), false)) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    v_mgr := coalesce(is_facility_manager(p.facility_id), false) or coalesce(is_admin(), false);
    if p.status = 'pending' then raise exception 'Check the medicine in before giving it.' using errcode = '22023'; end if;
    if p.status = 'stopped' then raise exception 'This medicine was stopped.' using errcode = '22023'; end if;
    new.facility_id := p.facility_id; new.child_id := p.child_id;
    new.given_at := coalesce(new.given_at, now());
    if new.given_at > now() + interval '5 minutes' then raise exception 'That time is in the future.' using errcode = '22023'; end if;
    if new.given_at < now() - interval '24 hours' and not v_mgr then
      raise exception 'Doses older than a day can only be added by the director or office.' using errcode = '42501';
    end if;
    if p.received_at is not null and new.given_at < p.received_at - interval '5 minutes' and not v_mgr then
      raise exception 'That time is before the medicine was checked in (%). Ask the director or office to add it.',
        to_char(p.received_at at time zone 'America/Chicago', 'FMHH12:MI AM') using errcode = '42501';
    end if;
    v_day := (new.given_at at time zone 'America/Chicago')::date;
    if v_day < p.start_on or v_day > p.end_on then
      raise exception 'The family''s permission covers % to %.', to_char(p.start_on, 'Mon DD'), to_char(p.end_on, 'Mon DD') using errcode = '22023';
    end if;
    if new.outcome = 'given' and p.min_hours is not null then
      select max(d.given_at) into v_last from daycare_med_doses d
       where d.permission_id = p.id and d.outcome = 'given' and d.voided_at is null
         and d.given_at > new.given_at - make_interval(mins => (p.min_hours * 60)::int)
         and d.given_at < new.given_at + make_interval(mins => (p.min_hours * 60)::int);
      if v_last is not null then
        raise exception 'Too soon: it was given at %, and the form says at least % hours apart.',
          to_char(v_last at time zone 'America/Chicago', 'FMHH12:MI AM'), rtrim(rtrim(p.min_hours::text, '0'), '.') using errcode = '22023';
      end if;
    end if;
    new.amount := coalesce(nullif(btrim(coalesce(new.amount, '')), ''), p.dose);
    new.notes := nullif(btrim(coalesce(new.notes, '')), '');
    new.given_by := auth.uid(); new.given_by_name := coalesce(facility_staff_name(p.facility_id), 'Staff');
    new.created_at := now(); new.voided_at := null; new.voided_by_name := null; new.void_reason := null;
    return new;
  end if;

  -- UPDATE: a dose is never edited, only removed (kept on record with the reason)
  if pg_trigger_depth() > 1 then return new; end if;
  if old.voided_at is not null then raise exception 'This dose was already removed.' using errcode = '22023'; end if;
  if new.voided_at is null then raise exception 'A logged dose can''t be changed. Remove it and log it again.' using errcode = '22023'; end if;
  if not (coalesce(is_facility_manager(old.facility_id), false) or coalesce(is_admin(), false)
          or (old.given_by = auth.uid() and old.created_at > now() - interval '30 minutes')) then
    raise exception 'Only the person who logged it (within 30 minutes) or the director or office can remove a dose.' using errcode = '42501';
  end if;
  v_reason := nullif(btrim(coalesce(new.void_reason, '')), '');
  if v_reason is null then raise exception 'Say why the dose is being removed.' using errcode = '22023'; end if;
  new := old;
  new.voided_at := now(); new.void_reason := v_reason;
  new.voided_by_name := coalesce(facility_staff_name(old.facility_id), 'Staff');
  return new;
end $$;
