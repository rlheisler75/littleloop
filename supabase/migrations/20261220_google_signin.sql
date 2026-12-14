-- Totter gap G (part 2): "Continue with Google". Accounts made through Google arrive with no role
-- in their metadata, so handle_new_user() makes no sitter row. After the person picks sitter / parent /
-- daycare (the app saves it to their metadata), the app calls this to finish: it makes the sitter row
-- for sitters, exactly as handle_new_user() does for email sign-ups. Safe to call more than once.
-- (Parent and staff invites still connect by email through the existing auth.users triggers and
-- claim_staff_invites(), as long as the Google account uses the invited email.)
create or replace function public.finish_oauth_signup(p_ref text default null)
returns text language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare u auth.users; v_role text; v_ref uuid; v_name text;
begin
  select * into u from auth.users where id = auth.uid();
  if u.id is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  v_role := u.raw_user_meta_data->>'role';
  if v_role is null or v_role not in ('sitter', 'parent', 'daycare') then return null; end if;
  if v_role = 'sitter' then
    v_name := coalesce(nullif(btrim(u.raw_user_meta_data->>'name'), ''), nullif(btrim(u.raw_user_meta_data->>'full_name'), ''), 'New Sitter');
    select id into v_ref from sitters where referral_code = lower(btrim(coalesce(p_ref, ''))) and id <> u.id;
    insert into sitters (id, name, email, referred_by) values (u.id, left(v_name, 100), u.email, v_ref)
    on conflict (id) do update set email = excluded.email,
      referred_by = coalesce(sitters.referred_by, excluded.referred_by);
  end if;
  return v_role;
end $$;
revoke execute on function public.finish_oauth_signup(text) from public, anon;
grant execute on function public.finish_oauth_signup(text) to authenticated;
