-- QA paket 1 (Q1, Q2, Q3, Q5). Yalniz create or replace; imzalar degismedigi icin grant'lar korunur.
-- Sinirlar arayuzden alindi (js/ui/play.js: MAX_TEAMS=4, MAX_PLAYERS=4, ozel baslangic 2..9999).
-- Turlarda ust sinirlar (3000 tur, tur numarasi 1..1000) arayuzde olmayan makul tavanlardir.

-- Q2: maç içeriği doğrulama (js/store-memory.js checkMatch ile aynı kurallar). Hatada 'invalid'.
create or replace function public._check_match(rec jsonb) returns void
language plpgsql stable security definer set search_path = public as $$
declare
  tm jsonb; pl jsonb; ntm int; pid uuid; seen uuid[] := '{}';
begin
  if jsonb_typeof(rec) is distinct from 'object' then raise exception 'invalid'; end if;
  perform (rec->>'id')::uuid;
  if jsonb_typeof(rec->'teams') is distinct from 'array' then raise exception 'invalid'; end if;
  ntm := jsonb_array_length(rec->'teams');
  if ntm < 2 or ntm > 4 then raise exception 'invalid'; end if;
  for tm in select * from jsonb_array_elements(rec->'teams') loop
    if jsonb_typeof(tm) is distinct from 'object' or jsonb_typeof(tm->'players') is distinct from 'array' then
      raise exception 'invalid';
    end if;
    if jsonb_array_length(tm->'players') < 1 or jsonb_array_length(tm->'players') > 4 then
      raise exception 'invalid';
    end if;
    for pl in select * from jsonb_array_elements(tm->'players') loop
      if jsonb_typeof(pl) is distinct from 'string' then raise exception 'invalid'; end if;
      pid := (pl #>> '{}')::uuid;
      if pid = any(seen) then raise exception 'invalid'; end if;
      seen := seen || pid;
      if not exists (select 1 from public.players p where p.id = pid and p.deleted_at is null) then
        raise exception 'invalid';
      end if;
    end loop;
    if tm ? 'tteam' and jsonb_typeof(tm->'tteam') not in ('number', 'null') then raise exception 'invalid'; end if;
    if jsonb_typeof(tm->'tteam') = 'number' then perform (tm->>'tteam')::int; end if;
  end loop;
  if jsonb_typeof(rec->'winner_team') is distinct from 'number' then raise exception 'invalid'; end if;
  if (rec->>'winner_team')::int < 0 or (rec->>'winner_team')::int >= ntm then raise exception 'invalid'; end if;
  if jsonb_typeof(rec->'start_score') is distinct from 'number'
     or (rec->>'start_score')::int < 2 or (rec->>'start_score')::int > 9999 then
    raise exception 'invalid';
  end if;
  if jsonb_typeof(rec->'played_at') = 'string' then
    if (rec->>'played_at')::timestamptz > now() + interval '1 hour' then raise exception 'invalid'; end if;
  end if;
  if jsonb_typeof(rec->'tournament_id') = 'string' then perform (rec->>'tournament_id')::uuid; end if;
  if rec ? 'turns' and jsonb_typeof(rec->'turns') is distinct from 'null' then
    if jsonb_typeof(rec->'turns') is distinct from 'array' then raise exception 'invalid'; end if;
    if jsonb_array_length(rec->'turns') > 3000 then raise exception 'invalid'; end if;
    if exists (
      select 1 from jsonb_to_recordset(rec->'turns')
        as x(seq int, team int, player_id uuid, round int, score int, bust boolean, finish boolean)
      where x.seq is null or x.team is null or x.player_id is null or x.round is null
         or x.score is null or x.bust is null or x.finish is null
         or x.seq < 0 or x.team < 0 or x.team >= ntm
         or x.round < 1 or x.round > 1000
         or x.score < 0 or x.score > 180
         or not exists (
           select 1 from jsonb_array_elements_text(rec->'teams'->x.team->'players') t(v) where t.v::uuid = x.player_id)
    ) then raise exception 'invalid'; end if;
  end if;
exception when others then
  raise exception 'invalid';
end $$;

-- Q1: var olan maçı yalnız giren ya da yönetici yazabilir (silinmişi geri açmak dahil). created_by hiç değişmez.
create or replace function public._put_match(rec jsonb, p_tid uuid, p_slot text, p_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare mid uuid := (rec->>'id')::uuid; tid uuid := p_tid; slot_ text := p_slot; owner uuid; found_ boolean;
begin
  select x.created_by, true into owner, found_ from public.matches x where x.id = mid for update;
  if coalesce(found_, false) and owner is distinct from p_uid and not public.is_admin() then
    raise exception 'forbidden';
  end if;
  if tid is not null and not exists (select 1 from public.tournaments x where x.id = tid) then
    tid := null;
  end if;
  if tid is null then slot_ := null; end if;
  insert into public.matches (id, played_at, start_score, teams, winner_team, created_by,
    tournament_id, tournament_slot, updated_at, deleted_at, deleted_by)
  values (mid, coalesce((rec->>'played_at')::timestamptz, now()), (rec->>'start_score')::int,
    rec->'teams', (rec->>'winner_team')::int, p_uid, tid, slot_, now(), null, null)
  on conflict (id) do update set
    played_at = excluded.played_at, start_score = excluded.start_score, teams = excluded.teams,
    winner_team = excluded.winner_team, tournament_id = excluded.tournament_id,
    tournament_slot = excluded.tournament_slot, updated_at = now(), deleted_at = null, deleted_by = null;
  delete from public.turns where match_id = mid;
  insert into public.turns (match_id, seq, team, player_id, round, score, bust, finish)
  select mid, x.seq, x.team, x.player_id, x.round, x.score, x.bust, x.finish
  from jsonb_to_recordset(case when jsonb_typeof(rec->'turns') = 'array' then rec->'turns' else '[]'::jsonb end)
    as x(seq int, team int, player_id uuid, round int, score int, bust boolean, finish boolean);
end $$;

-- Q3: save_match turnuva maçı kabul etmez (istemci turnuva maçlarını report_tournament_match ile gönderir:
-- js/sync.js 'tmatch' işi). Turnuvaya bağlı mevcut bir maç da bu yoldan değiştirilemez.
create or replace function public.save_match(rec jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
begin
  perform public._check_match(rec);
  if nullif(rec->>'tournament_id', '') is not null or nullif(rec->>'tournament_slot', '') is not null then
    raise exception 'invalid';
  end if;
  if exists (select 1 from public.matches x where x.id = (rec->>'id')::uuid and x.tournament_id is not null) then
    raise exception 'invalid';
  end if;
  perform public._put_match(rec, null, null, uid);
end $$;

-- Q5: bitmiş turnuvanın maçı, başka aktif turnuva varken silinemez ('conflict', hint 'tournament_busy').
-- Giren/yönetici kuralı (20261215000000_delete_match_owner.sql) korunur.
create or replace function public.delete_match(match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  m public.matches%rowtype; calc jsonb; s jsonb; nxt jsonb; idx int; tstatus text;
begin
  select * into m from public.matches x where x.id = match_id for update;
  if not found then raise exception 'not_found'; end if;
  if m.deleted_at is not null then return; end if;
  if m.created_by is distinct from uid and not public.is_admin() then raise exception 'forbidden'; end if;
  if m.tournament_id is not null and m.tournament_slot is not null then
    perform 1 from public.tournaments x where x.id = m.tournament_id for update;
    select x.status into tstatus from public.tournaments x where x.id = m.tournament_id;
    if tstatus = 'done' and exists (
      select 1 from public.tournaments x where x.status = 'active' and x.id <> m.tournament_id
    ) then
      raise exception 'conflict' using hint = 'tournament_busy';
    end if;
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
