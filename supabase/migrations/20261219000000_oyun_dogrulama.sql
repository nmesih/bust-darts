-- K1: maç kaydı oyun motoruna göre yeniden oynatılır. Önceden yalnız biçim denetleniyordu; herhangi bir üye
-- RPC'yi doğrudan çağırıp turları boş ya da kurala aykırı bir "galibiyet" yazabiliyordu.
-- Kurallar js/game.js validGameLog ile birebir aynı (MemoryStore checkMatch de onu kullanır):
--   * en az bir tur; seq 0, 1, 2 ... boşluksuz
--   * ilk turu atan takımdan başlayarak takımlar sırayla atar: k. turun takımı (ilk + k) mod takım sayısı
--   * takım içinde oyuncular sırayla döner (bust turu da sırayı ilerletir)
--   * tur numarası 1 + k / takım sayısı
--   * skor kalanı aşarsa bust (kalan değişmez), aşmazsa kalandan düşer
--   * kalan tam 0 olan tur finish'tir, son turdur ve kazanan takıma aittir
-- Yalnız yeni yazmaları etkiler; mevcut kayıtlara dokunulmaz. Uygulamanın ürettiği her kayıt bu kurallara uyar
-- (geri alma turu kayıttan tamamen siler). İmzalar değişmediği için mevcut grant'lar korunur.

create or replace function public._check_game(rec jsonb) returns void
language plpgsql immutable set search_path = public as $$
declare
  ntm int := jsonb_array_length(rec->'teams');
  n int := case when jsonb_typeof(rec->'turns') = 'array' then jsonb_array_length(rec->'turns') else 0 end;
  rem int[] := array_fill((rec->>'start_score')::int, array[ntm]);  -- 1 tabanlı: takım i -> rem[i+1]
  cnt int[] := array_fill(0, array[ntm]);                          -- takımın şimdiye kadarki tur sayısı
  k int := 0; first_team int; last_team int; last_finish boolean; pl jsonb;
  x record;
begin
  if n = 0 then raise exception 'invalid'; end if;
  for x in
    select * from jsonb_to_recordset(rec->'turns')
      as t(seq int, team int, player_id uuid, round int, score int, bust boolean, finish boolean)
    order by t.seq
  loop
    if k = 0 then first_team := x.team; end if;
    if x.seq <> k or x.team <> (first_team + k) % ntm or x.round <> k / ntm + 1 then
      raise exception 'invalid';
    end if;
    pl := rec->'teams'->x.team->'players';
    if x.player_id <> (pl->>(cnt[x.team + 1] % jsonb_array_length(pl)))::uuid then raise exception 'invalid'; end if;
    if x.bust <> (x.score > rem[x.team + 1]) then raise exception 'invalid'; end if;
    if not x.bust then rem[x.team + 1] := rem[x.team + 1] - x.score; end if;
    if x.finish <> (rem[x.team + 1] = 0) then raise exception 'invalid'; end if;
    if x.finish and k <> n - 1 then raise exception 'invalid'; end if;
    cnt[x.team + 1] := cnt[x.team + 1] + 1;
    last_team := x.team; last_finish := x.finish;
    k := k + 1;
  end loop;
  if not last_finish or last_team <> (rec->>'winner_team')::int then raise exception 'invalid'; end if;
end $$;

revoke execute on function public._check_game(jsonb) from public, anon, authenticated;

-- _check_match: paket 2 sürümüyle aynı, sonunda _check_game çağrılır.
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
         or x.score in (163, 166, 169, 172, 173, 175, 176, 178, 179)
         or not exists (
           select 1 from jsonb_array_elements_text(rec->'teams'->x.team->'players') t(v) where t.v::uuid = x.player_id)
    ) then raise exception 'invalid'; end if;
  end if;
  -- K1: turlar gercek bir oyunu anlatmali (bos ya da kurala aykiri kayitla galibiyet yazilamaz).
  perform public._check_game(rec);
exception when others then
  raise exception 'invalid';
end $$;
