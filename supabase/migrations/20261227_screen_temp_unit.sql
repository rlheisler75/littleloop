-- °F or °C for the weather on the family home screen and the daycare lobby screen.
-- temp_unit is set next to the weather ZIP; the public board functions add screen.temp_unit.
alter table public.family_screens         add column if not exists temp_unit text not null default 'F' check (temp_unit in ('F', 'C'));
alter table public.facility_lobby_screens add column if not exists temp_unit text not null default 'F' check (temp_unit in ('F', 'C'));

create or replace function public.family_screen_board(p_token uuid)
returns jsonb language sql security definer set search_path to 'public' as $$
  select case when b ? 'error' then b
              else jsonb_set(jsonb_set(b, '{screen,edge_margin}', to_jsonb(coalesce(s.edge_margin, 0))),
                             '{screen,temp_unit}', to_jsonb(coalesce(s.temp_unit, 'F'))) end
    from family_screen_board_base(p_token) b
    left join family_screens s on s.token = p_token
$$;
create or replace function public.facility_lobby_board(p_token uuid)
returns jsonb language sql security definer set search_path to 'public' as $$
  select case when b ? 'error' then b
              else jsonb_set(jsonb_set(b, '{screen,edge_margin}', to_jsonb(coalesce(s.edge_margin, 0))),
                             '{screen,temp_unit}', to_jsonb(coalesce(s.temp_unit, 'F'))) end
    from facility_lobby_board_base(p_token) b
    left join facility_lobby_screens s on s.token = p_token
$$;
revoke execute on function public.family_screen_board(uuid), public.facility_lobby_board(uuid) from public;
grant execute on function public.family_screen_board(uuid), public.facility_lobby_board(uuid) to anon, authenticated;
