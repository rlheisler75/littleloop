-- "TV edge margin" for the family home screen and the daycare lobby screen: many TVs zoom in and cut
-- off the edges (overscan). edge_margin = a border around the whole screen, in % of its size (0 = off).
-- The board functions keep their bodies (renamed *_base); the public ones add screen.edge_margin.
alter table public.family_screens         add column if not exists edge_margin smallint not null default 0 check (edge_margin between 0 and 8);
alter table public.facility_lobby_screens add column if not exists edge_margin smallint not null default 0 check (edge_margin between 0 and 8);

do $$ begin
  if to_regprocedure('public.family_screen_board_base(uuid)') is null then
    alter function public.family_screen_board(uuid) rename to family_screen_board_base;
  end if;
  if to_regprocedure('public.facility_lobby_board_base(uuid)') is null then
    alter function public.facility_lobby_board(uuid) rename to facility_lobby_board_base;
  end if;
end $$;
revoke execute on function public.family_screen_board_base(uuid), public.facility_lobby_board_base(uuid) from public, anon, authenticated;

create or replace function public.family_screen_board(p_token uuid)
returns jsonb language sql security definer set search_path to 'public' as $$
  select case when b ? 'error' then b
              else jsonb_set(b, '{screen,edge_margin}', to_jsonb(coalesce((select edge_margin from family_screens where token = p_token), 0))) end
    from family_screen_board_base(p_token) b
$$;
create or replace function public.facility_lobby_board(p_token uuid)
returns jsonb language sql security definer set search_path to 'public' as $$
  select case when b ? 'error' then b
              else jsonb_set(b, '{screen,edge_margin}', to_jsonb(coalesce((select edge_margin from facility_lobby_screens where token = p_token), 0))) end
    from facility_lobby_board_base(p_token) b
$$;
revoke execute on function public.family_screen_board(uuid), public.facility_lobby_board(uuid) from public;
grant execute on function public.family_screen_board(uuid), public.facility_lobby_board(uuid) to anon, authenticated;
