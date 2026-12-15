-- Maçı yalnız giren üye ya da yönetici silebilir.
create or replace function public.delete_match(match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  m public.matches%rowtype; calc jsonb; s jsonb; nxt jsonb; idx int;
begin
  select * into m from public.matches x where x.id = match_id for update;
  if not found then raise exception 'not_found'; end if;
  if m.deleted_at is not null then return; end if;
  if m.created_by is distinct from uid and not public.is_admin() then raise exception 'forbidden'; end if;
  if m.tournament_id is not null and m.tournament_slot is not null then
    perform 1 from public.tournaments x where x.id = m.tournament_id for update;
    calc := public.bracket_calc(m.tournament_id);
    select e into s from jsonb_array_elements(calc->'slots') e where e->>'slot' = m.tournament_slot;
    if s is not null and (s->'matchIds') @> to_jsonb(m.id::text) and jsonb_typeof(s->'winner') = 'number' then
      idx := substring(m.tournament_slot from 'm(\d+)$')::int / 2;
      select e into nxt from jsonb_array_elements(calc->'slots') e
        where e->>'slot' = 'r' || ((s->>'round')::int + 1) || 'm' || idx;
      if nxt is not null and jsonb_array_length(nxt->'matchIds') > 0 then raise exception 'conflict'; end if;
    end if;
  end if;
  update public.matches x set deleted_at = now(), deleted_by = uid, updated_at = now() where x.id = match_id;
  if m.tournament_id is not null then perform public.refresh_tournament(m.tournament_id); end if;
end $$;
