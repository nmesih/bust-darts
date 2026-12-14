-- Bust: lig ve turnuva şeması, RLS ve RPC'ler (tasarım 8.3 ve 8.4).
-- Tüm yazmalar security definer RPC ile yapılır; tablolarda istemciye yalnız select (ve players için
-- name/emoji/color update) verilir. Hata kodları 'raise exception <kod>' ile döner:
-- auth, forbidden, invalid, invalid_invite, taken, conflict, not_found.

-- ---------------------------------------------------------------------------
-- Yardımcılar (saf)
-- ---------------------------------------------------------------------------

-- js/util.js normalizeName ile aynı: kırp, boşlukları tekle, tr küçük harf, ı -> i (ALI = Alı = ALİ = ali).
create function public.norm_name(s text) returns text
language sql immutable parallel safe set search_path = public as $$
  select translate(
    lower(translate(regexp_replace(regexp_replace(s, '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g'), 'İI', 'ii')),
    'ı', 'i')
$$;

create function public.trim_ws(s text) returns text
language sql immutable parallel safe set search_path = public as $$
  select regexp_replace(s, '^\s+|\s+$', '', 'g')
$$;

-- ISO 8601 UTC, milisaniyeli (JS toISOString ile aynı biçim; dizge karşılaştırması güvenli olsun).
create function public.iso(ts timestamptz) returns text
language sql immutable parallel safe set search_path = public as $$
  select to_char(ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

-- ---------------------------------------------------------------------------
-- Tablolar
-- ---------------------------------------------------------------------------

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 3 and 20 and username ~ '^[[:alnum:]_.]+$'),
  username_key text generated always as (public.norm_name(username)) stored not null unique,
  is_admin boolean not null default false,
  joined_at timestamptz not null default now()
);

create table public.settings (
  id int primary key check (id = 1),
  invite_code text not null
);

create table public.players (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 20 and name !~ '[[:cntrl:]]'),
  emoji text not null check (char_length(emoji) between 1 and 32),
  color text not null check (char_length(color) between 1 and 32),
  user_id uuid unique references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index players_name_live on public.players (public.norm_name(name)) where deleted_at is null;

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_score int not null check (start_score > 0),
  final_best_of int not null check (final_best_of in (1, 3)),
  teams jsonb not null,
  draw jsonb not null,
  status text not null default 'active' check (status in ('active', 'done', 'cancelled')),
  champion_team int,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.matches (
  id uuid primary key,
  played_at timestamptz not null default now(),
  start_score int not null check (start_score > 0),
  teams jsonb not null,
  winner_team int not null,
  created_by uuid references auth.users (id) on delete set null,
  tournament_id uuid references public.tournaments (id) on delete set null,
  tournament_slot text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references auth.users (id) on delete set null
);
create index matches_played_at on public.matches (played_at);
create index matches_tournament on public.matches (tournament_id, tournament_slot) where tournament_id is not null;

create table public.turns (
  match_id uuid not null references public.matches (id) on delete cascade,
  seq int not null,
  team int not null,
  player_id uuid not null,
  round int not null,
  score int not null,
  bust boolean not null,
  finish boolean not null,
  primary key (match_id, seq)
);

create table public.tournament_claims (
  tournament_id uuid not null references public.tournaments (id) on delete cascade,
  slot text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  claimed_at timestamptz not null default now(),
  primary key (tournament_id, slot)
);

-- ---------------------------------------------------------------------------
-- Üyelik denetimi
-- ---------------------------------------------------------------------------

create function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid())
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select m.is_admin from public.members m where m.user_id = auth.uid()), false)
$$;

-- RPC içinden çağrılır: oturum yoksa 'auth', üye değilse 'forbidden'. Üye kimliğini döndürür.
create function public.require_member() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'auth'; end if;
  if not exists (select 1 from public.members m where m.user_id = u) then raise exception 'forbidden'; end if;
  return u;
end $$;

create function public.require_admin() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare u uuid := public.require_member();
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return u;
end $$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.members enable row level security;
alter table public.settings enable row level security;
alter table public.players enable row level security;
alter table public.matches enable row level security;
alter table public.turns enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_claims enable row level security;

create policy members_select on public.members for select to authenticated using (public.is_member());
create policy settings_select on public.settings for select to authenticated using (public.is_admin());
create policy players_select on public.players for select to authenticated using (public.is_member());
create policy players_update on public.players for update to authenticated
  using (public.is_member() and (user_id is null or user_id = auth.uid() or public.is_admin()))
  with check (public.is_member() and (user_id is null or user_id = auth.uid() or public.is_admin()));
create policy matches_select on public.matches for select to authenticated using (public.is_member());
create policy turns_select on public.turns for select to authenticated using (public.is_member());
create policy tournaments_select on public.tournaments for select to authenticated using (public.is_member());
create policy claims_select on public.tournament_claims for select to authenticated using (public.is_member());

-- ---------------------------------------------------------------------------
-- JSON biçimleri (js/store-memory.js kayıt şekilleriyle birebir)
-- ---------------------------------------------------------------------------

create function public.player_json(p public.players) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', p.id, 'name', p.name, 'emoji', p.emoji, 'color', p.color,
    'user_id', p.user_id, 'created_by', p.created_by, 'deleted_at', public.iso(p.deleted_at))
$$;

create function public.match_json(m public.matches) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', m.id, 'played_at', public.iso(m.played_at), 'start_score', m.start_score,
    'teams', m.teams, 'winner_team', m.winner_team, 'created_by', m.created_by,
    'tournament_id', m.tournament_id, 'tournament_slot', m.tournament_slot,
    'deleted_at', public.iso(m.deleted_at),
    'turns', coalesce((
      select jsonb_agg(jsonb_build_object('seq', t.seq, 'team', t.team, 'player_id', t.player_id,
        'round', t.round, 'score', t.score, 'bust', t.bust, 'finish', t.finish) order by t.seq)
      from public.turns t where t.match_id = m.id), '[]'::jsonb))
$$;

create function public.tournament_json(t public.tournaments) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'start_score', t.start_score,
    'final_best_of', t.final_best_of, 'teams', t.teams, 'draw', t.draw, 'status', t.status,
    'champion_team', t.champion_team, 'created_by', t.created_by, 'created_at', public.iso(t.created_at))
$$;

create function public.session_json(p_uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('userId', m.user_id, 'username', m.username, 'isAdmin', m.is_admin,
    'playerId', (select p.id from public.players p where p.user_id = m.user_id and p.deleted_at is null))
  from public.members m where m.user_id = p_uid
$$;

-- ---------------------------------------------------------------------------
-- Doğrulama
-- ---------------------------------------------------------------------------

create function public.valid_player_name(s text) returns boolean
language sql immutable set search_path = public as $$
  select s is not null
    and char_length(public.trim_ws(s)) between 1 and 20
    and public.trim_ws(s) !~ '[[:cntrl:]]'
$$;

-- Maç kaydı biçimi (store-memory prepMatch ile aynı, biraz daha sıkı). Hatada 'invalid'.
create function public._check_match(rec jsonb) returns void
language plpgsql stable set search_path = public as $$
declare tm jsonb;
begin
  if jsonb_typeof(rec) is distinct from 'object' then raise exception 'invalid'; end if;
  perform (rec->>'id')::uuid;
  if jsonb_typeof(rec->'teams') is distinct from 'array' or jsonb_array_length(rec->'teams') < 2 then
    raise exception 'invalid';
  end if;
  for tm in select * from jsonb_array_elements(rec->'teams') loop
    if jsonb_typeof(tm) is distinct from 'object' or jsonb_typeof(tm->'players') is distinct from 'array' then
      raise exception 'invalid';
    end if;
    if tm ? 'tteam' and jsonb_typeof(tm->'tteam') not in ('number', 'null') then raise exception 'invalid'; end if;
    if jsonb_typeof(tm->'tteam') = 'number' then perform (tm->>'tteam')::int; end if;
  end loop;
  if jsonb_typeof(rec->'winner_team') is distinct from 'number' then raise exception 'invalid'; end if;
  if (rec->>'winner_team')::int < 0 or (rec->>'winner_team')::int >= jsonb_array_length(rec->'teams') then
    raise exception 'invalid';
  end if;
  if jsonb_typeof(rec->'start_score') is distinct from 'number' or (rec->>'start_score')::int <= 0 then
    raise exception 'invalid';
  end if;
  if jsonb_typeof(rec->'played_at') = 'string' then perform (rec->>'played_at')::timestamptz; end if;
  if jsonb_typeof(rec->'tournament_id') = 'string' then perform (rec->>'tournament_id')::uuid; end if;
  if rec ? 'turns' and jsonb_typeof(rec->'turns') is distinct from 'null' then
    if jsonb_typeof(rec->'turns') is distinct from 'array' then raise exception 'invalid'; end if;
    if exists (
      select 1 from jsonb_to_recordset(rec->'turns')
        as x(seq int, team int, player_id uuid, round int, score int, bust boolean, finish boolean)
      where x.seq is null or x.team is null or x.player_id is null or x.round is null
         or x.score is null or x.bust is null or x.finish is null
    ) then raise exception 'invalid'; end if;
  end if;
exception when others then
  raise exception 'invalid';
end $$;

-- ---------------------------------------------------------------------------
-- Turnuva ağacı (js/bracket.js bracketState'in SQL karşılığı; kaynak: draw + silinmemiş maçlar)
-- Sonuç: {"slots":[{slot,round,teams:[a,b],bestOf,wins:[x,y],winner,bye,playable,matchIds}], "champion": int|null}
-- p_exclude verilen maç yokmuş gibi hesaplanır (aynı maçın yeniden gönderimi için).
-- ---------------------------------------------------------------------------

create function public.bracket_calc(p_tid uuid, p_exclude uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t public.tournaments%rowtype;
  sz int; nrounds int; cnt int; r int; i int;
  sname text; a int; b int; w int; best int; need int; w0 int; w1 int; mw int;
  tt0 int; tt1 int; ok boolean; isbye boolean; v jsonb;
  ids jsonb; winners jsonb := '{}'::jsonb; slots jsonb := '[]'::jsonb;
  m record;
begin
  select * into t from public.tournaments where id = p_tid;
  if not found then return null; end if;
  sz := (t.draw->>'size')::int;
  nrounds := 0; cnt := sz;
  while cnt > 1 loop cnt := cnt / 2; nrounds := nrounds + 1; end loop;
  for r in 1..nrounds loop
    for i in 0..(sz >> r) - 1 loop
      sname := 'r' || r || 'm' || i;
      if r = 1 then
        v := t.draw->'pairs'->i->0;
        a := case when jsonb_typeof(v) = 'number' then (v #>> '{}')::int end;
        v := t.draw->'pairs'->i->1;
        b := case when jsonb_typeof(v) = 'number' then (v #>> '{}')::int end;
      else
        a := (winners->>('r' || (r - 1) || 'm' || (2 * i)))::int;
        b := (winners->>('r' || (r - 1) || 'm' || (2 * i + 1)))::int;
      end if;
      best := case when r = nrounds then t.final_best_of else 1 end;
      w0 := 0; w1 := 0; w := null; ids := '[]'::jsonb; isbye := false;
      if r = 1 and (a is null) <> (b is null) then
        isbye := true; w := coalesce(a, b);
      elsif a is not null and b is not null then
        need := best / 2 + 1;
        for m in
          select x.id, x.teams, x.winner_team from public.matches x
          where x.tournament_id = p_tid and x.tournament_slot = sname and x.deleted_at is null
            and (p_exclude is null or x.id <> p_exclude) and jsonb_array_length(x.teams) = 2
          order by x.played_at, x.id
        loop
          exit when w is not null;
          tt0 := (m.teams->0->>'tteam')::int;
          tt1 := (m.teams->1->>'tteam')::int;
          ok := (tt0 = a and tt1 = b) or (tt0 = b and tt1 = a);
          continue when not coalesce(ok, false);
          mw := (m.teams->m.winner_team->>'tteam')::int;
          if mw = a then w0 := w0 + 1; else w1 := w1 + 1; end if;
          ids := ids || to_jsonb(m.id);
          if w0 >= need then w := a; elsif w1 >= need then w := b; end if;
        end loop;
      end if;
      if w is not null then winners := winners || jsonb_build_object(sname, w); end if;
      slots := slots || jsonb_build_object('slot', sname, 'round', r, 'teams', jsonb_build_array(a, b),
        'bestOf', best, 'wins', jsonb_build_array(w0, w1), 'winner', w, 'bye', isbye,
        'playable', (a is not null and b is not null and w is null), 'matchIds', ids);
    end loop;
  end loop;
  return jsonb_build_object('slots', slots, 'champion', (winners->>('r' || nrounds || 'm0'))::int);
end $$;

-- Şampiyon varsa done, yoksa active (iptal edilmişe dokunmaz).
create function public.refresh_tournament(p_tid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tournaments%rowtype; c int;
begin
  select * into t from public.tournaments where id = p_tid;
  if not found or t.status = 'cancelled' then return; end if;
  c := (public.bracket_calc(p_tid)->>'champion')::int;
  update public.tournaments set status = case when c is null then 'active' else 'done' end,
    champion_team = c, updated_at = now() where id = p_tid;
end $$;

-- Maç + turlar tek işlemde (sil-yeniden yaz), silinmişse geri açar. Turnuva yoksa slotsuz kaydeder.
create function public._put_match(rec jsonb, p_tid uuid, p_slot text, p_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare mid uuid := (rec->>'id')::uuid; tid uuid := p_tid; slot_ text := p_slot;
begin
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

-- ---------------------------------------------------------------------------
-- RPC: oturum ve üyelik
-- ---------------------------------------------------------------------------

create function public.ping() returns boolean
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  select count(*) into n from public.members;
  return true;
end $$;

create function public.my_session() returns jsonb
language sql stable security definer set search_path = public as $$
  select public.session_json(auth.uid())
$$;

-- Auth'ta hesap açıldıktan sonra çağrılır. Oturum e-postası kullanıcı adından türetilen adresle aynı olmalı.
create function public.join_league(invite_code text, username text) returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare
  uid uuid := auth.uid();
  uname text := public.trim_ws(username);
  have_email text; want_email text; real_code text;
begin
  if uid is null then raise exception 'auth'; end if;
  if exists (select 1 from public.members m where m.user_id = uid) then
    return public.session_json(uid);
  end if;
  if uname is null or char_length(uname) not between 3 and 20 or uname !~ '^[[:alnum:]_.]+$' then
    raise exception 'invalid';
  end if;
  select u.email into have_email from auth.users u where u.id = uid;
  want_email := 'u' || encode(convert_to(public.norm_name(uname), 'UTF8'), 'hex') || '@example.com';
  if have_email is distinct from want_email then raise exception 'invalid'; end if;
  select s.invite_code into real_code from public.settings s where s.id = 1;
  if real_code is null or public.trim_ws(coalesce(invite_code, '')) <> real_code then
    raise exception 'invalid_invite';
  end if;
  begin
    insert into public.members (user_id, username) values (uid, uname);
  exception when unique_violation then
    raise exception 'taken';
  end;
  return public.session_json(uid);
end $$;

-- ---------------------------------------------------------------------------
-- RPC: oyuncular
-- ---------------------------------------------------------------------------

create function public.create_player(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  pid uuid; pname text; pemoji text; pcolor text; ex public.players%rowtype; r public.players%rowtype;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'invalid'; end if;
  begin
    pid := coalesce((p->>'id')::uuid, gen_random_uuid());
  exception when others then raise exception 'invalid';
  end;
  pname := public.trim_ws(p->>'name'); pemoji := p->>'emoji'; pcolor := p->>'color';
  if not public.valid_player_name(pname) or coalesce(char_length(pemoji), 0) not between 1 and 32
     or coalesce(char_length(pcolor), 0) not between 1 and 32 then
    raise exception 'invalid';
  end if;
  select * into ex from public.players x where x.id = pid;
  if found then
    -- Aynı kimlikle aynı ad: yeniden gönderim, mevcut kaydı döndür.
    if ex.deleted_at is null and public.norm_name(ex.name) = public.norm_name(pname) then
      return public.player_json(ex);
    end if;
    raise exception 'conflict';
  end if;
  if exists (select 1 from public.players x where x.deleted_at is null and public.norm_name(x.name) = public.norm_name(pname)) then
    raise exception 'taken';
  end if;
  begin
    insert into public.players (id, name, emoji, color, created_by) values (pid, pname, pemoji, pcolor, uid)
      returning * into r;
  exception when unique_violation then raise exception 'taken';
  end;
  return public.player_json(r);
end $$;

create function public.update_player(player_id uuid, patch jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  p public.players%rowtype; nm text;
begin
  if jsonb_typeof(patch) is distinct from 'object' then raise exception 'invalid'; end if;
  select * into p from public.players x where x.id = player_id and x.deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if p.user_id is not null and p.user_id <> uid and not public.is_admin() then raise exception 'forbidden'; end if;
  if patch ? 'name' then
    nm := public.trim_ws(patch->>'name');
    if not public.valid_player_name(nm) then raise exception 'invalid'; end if;
    if exists (select 1 from public.players x where x.deleted_at is null and x.id <> player_id
               and public.norm_name(x.name) = public.norm_name(nm)) then
      raise exception 'taken';
    end if;
    p.name := nm;
  end if;
  if patch ? 'emoji' then
    if coalesce(char_length(patch->>'emoji'), 0) not between 1 and 32 then raise exception 'invalid'; end if;
    p.emoji := patch->>'emoji';
  end if;
  if patch ? 'color' then
    if coalesce(char_length(patch->>'color'), 0) not between 1 and 32 then raise exception 'invalid'; end if;
    p.color := patch->>'color';
  end if;
  begin
    update public.players x set name = p.name, emoji = p.emoji, color = p.color where x.id = player_id;
  exception when unique_violation then raise exception 'taken';
  end;
  return public.player_json(p);
end $$;

create function public.claim_player(player_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  p public.players%rowtype;
begin
  select * into p from public.players x where x.id = player_id and x.deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if p.user_id is not null then raise exception 'conflict'; end if;
  if exists (select 1 from public.players x where x.user_id = uid and x.deleted_at is null) then
    raise exception 'conflict';
  end if;
  update public.players x set user_id = uid where x.id = player_id returning * into p;
  return public.player_json(p);
end $$;

create function public.create_own_player(name text, emoji text, color text) returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare
  uid uuid := public.require_member();
  nm text := public.trim_ws(name);
  r public.players%rowtype;
begin
  if not public.valid_player_name(nm) or coalesce(char_length(emoji), 0) not between 1 and 32
     or coalesce(char_length(color), 0) not between 1 and 32 then
    raise exception 'invalid';
  end if;
  if exists (select 1 from public.players x where x.user_id = uid and x.deleted_at is null) then
    raise exception 'conflict';
  end if;
  if exists (select 1 from public.players x where x.deleted_at is null and public.norm_name(x.name) = public.norm_name(nm)) then
    raise exception 'taken';
  end if;
  begin
    insert into public.players (id, name, emoji, color, user_id, created_by)
      values (gen_random_uuid(), nm, emoji, color, uid, uid) returning * into r;
  exception when unique_violation then raise exception 'taken';
  end;
  return public.player_json(r);
end $$;

-- ---------------------------------------------------------------------------
-- RPC: maçlar
-- ---------------------------------------------------------------------------

-- Idempotent kayıt; silinmişse geri açar. Turnuva alanları doluysa turnuva durumu yeniden hesaplanır.
create function public.save_match(rec jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  tid uuid;
begin
  perform public._check_match(rec);
  tid := nullif(rec->>'tournament_id', '')::uuid;
  if tid is not null then perform 1 from public.tournaments x where x.id = tid for update; end if;
  perform public._put_match(rec, tid, nullif(rec->>'tournament_slot', ''), uid);
  if tid is not null then perform public.refresh_tournament(tid); end if;
end $$;

create function public.delete_match(match_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  m public.matches%rowtype; calc jsonb; s jsonb; nxt jsonb; idx int;
begin
  select * into m from public.matches x where x.id = match_id for update;
  if not found then raise exception 'not_found'; end if;
  if m.deleted_at is not null then return; end if;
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

create function public.list_matches() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_member();
  return coalesce((select jsonb_agg(public.match_json(m) order by m.played_at, m.id) from public.matches m), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------------
-- RPC: turnuvalar
-- ---------------------------------------------------------------------------

create function public.list_tournaments() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_member();
  return coalesce((select jsonb_agg(public.tournament_json(t) order by t.created_at, t.id) from public.tournaments t), '[]'::jsonb);
end $$;

create function public.create_tournament(t jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  sz int; nteams int; pr jsonb; v jsonb; r public.tournaments%rowtype; tm jsonb;
begin
  begin
    if jsonb_typeof(t) is distinct from 'object' or coalesce(public.trim_ws(t->>'name'), '') = ''
       or jsonb_typeof(t->'teams') is distinct from 'array' or jsonb_array_length(t->'teams') < 3
       or jsonb_typeof(t->'start_score') is distinct from 'number' or (t->>'start_score')::int <= 0
       or jsonb_typeof(t->'final_best_of') is distinct from 'number' or (t->>'final_best_of')::int not in (1, 3)
       or jsonb_typeof(t->'draw') is distinct from 'object' or jsonb_typeof(t->'draw'->'pairs') is distinct from 'array'
       or jsonb_typeof(t->'draw'->'size') is distinct from 'number' then
      raise exception 'invalid';
    end if;
    nteams := jsonb_array_length(t->'teams');
    sz := (t->'draw'->>'size')::int;
    if sz < 4 or sz > 64 or (sz & (sz - 1)) <> 0 or sz < nteams or jsonb_array_length(t->'draw'->'pairs') <> sz / 2 then
      raise exception 'invalid';
    end if;
    for tm in select * from jsonb_array_elements(t->'teams') loop
      if jsonb_typeof(tm) is distinct from 'object' or jsonb_typeof(tm->'players') is distinct from 'array' then
        raise exception 'invalid';
      end if;
    end loop;
    for pr in select * from jsonb_array_elements(t->'draw'->'pairs') loop
      if jsonb_typeof(pr) is distinct from 'array' or jsonb_array_length(pr) <> 2 then raise exception 'invalid'; end if;
      for v in select * from jsonb_array_elements(pr) loop
        if jsonb_typeof(v) = 'number' then
          if (v #>> '{}')::int < 0 or (v #>> '{}')::int >= nteams then raise exception 'invalid'; end if;
        elsif jsonb_typeof(v) <> 'null' then
          raise exception 'invalid';
        end if;
      end loop;
    end loop;
    if t ? 'id' and jsonb_typeof(t->'id') <> 'null' then perform (t->>'id')::uuid; end if;
  exception when others then
    raise exception 'invalid';
  end;
  perform pg_advisory_xact_lock(hashtext('bust.create_tournament'));
  if exists (select 1 from public.tournaments x where x.status = 'active') then raise exception 'conflict'; end if;
  insert into public.tournaments (id, name, start_score, final_best_of, teams, draw, created_by)
  values (coalesce(nullif(t->>'id', '')::uuid, gen_random_uuid()), public.trim_ws(t->>'name'),
    (t->>'start_score')::int, (t->>'final_best_of')::int, t->'teams', t->'draw', uid)
  returning * into r;
  return public.tournament_json(r);
end $$;

create function public.cancel_tournament(tid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_member();
begin
  perform 1 from public.tournaments x where x.id = tid for update;
  if not found then raise exception 'not_found'; end if;
  update public.tournaments x set status = 'cancelled', updated_at = now() where x.id = tid and x.status = 'active';
end $$;

-- Turnuva maçı: slot oynanabilirse ve takımlar eşleşiyorsa slota yazılır (true), aksi halde slotsuz lig maçı (false).
create function public.report_tournament_match(rec jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := public.require_member();
  mid uuid; tid uuid; sl text; t public.tournaments%rowtype; calc jsonb; s jsonb;
  tt0 int; tt1 int; accepted boolean := false;
begin
  perform public._check_match(rec);
  mid := (rec->>'id')::uuid;
  tid := nullif(rec->>'tournament_id', '')::uuid;
  sl := nullif(rec->>'tournament_slot', '');
  if tid is not null then
    -- Satır kilidi: iki telefon aynı slotu bitirirse ilk gelen kazanır.
    select * into t from public.tournaments x where x.id = tid for update;
    if found and t.status <> 'cancelled' and sl is not null and jsonb_array_length(rec->'teams') = 2 then
      calc := public.bracket_calc(tid, mid);
      select e into s from jsonb_array_elements(calc->'slots') e where e->>'slot' = sl;
      if s is not null and (s->>'playable')::boolean then
        tt0 := (rec->'teams'->0->>'tteam')::int;
        tt1 := (rec->'teams'->1->>'tteam')::int;
        accepted := tt0 is not null and tt1 is not null and tt0 <> tt1
          and tt0 in ((s->'teams'->>0)::int, (s->'teams'->>1)::int)
          and tt1 in ((s->'teams'->>0)::int, (s->'teams'->>1)::int);
      end if;
    end if;
  end if;
  perform public._put_match(rec, case when accepted then tid end, case when accepted then sl end, uid);
  if accepted then perform public.refresh_tournament(tid); end if;
  return accepted;
end $$;

-- "Oynatıyor" kaydı; aynı slota sonra gelen öncekinin üzerine yazar.
create function public.claim_slot(tid uuid, slot text) returns void
language plpgsql security definer set search_path = public as $$
#variable_conflict use_variable
declare uid uuid := public.require_member();
begin
  if not exists (select 1 from public.tournaments x where x.id = tid) then raise exception 'not_found'; end if;
  if slot is null or public.trim_ws(slot) = '' or char_length(slot) > 32 then raise exception 'invalid'; end if;
  insert into public.tournament_claims (tournament_id, slot, user_id, claimed_at) values (tid, slot, uid, now())
  on conflict on constraint tournament_claims_pkey do update set user_id = excluded.user_id, claimed_at = excluded.claimed_at;
end $$;

-- Son 30 dakikadaki kayıtlar (sunucu saati).
create function public.list_claims(tid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_variable
begin
  perform public.require_member();
  return coalesce((
    select jsonb_agg(jsonb_build_object('slot', c.slot, 'user_id', c.user_id,
      'username', coalesce(m.username, ''), 'claimed_at', public.iso(c.claimed_at)) order by c.claimed_at)
    from public.tournament_claims c left join public.members m on m.user_id = c.user_id
    where c.tournament_id = tid and c.claimed_at >= now() - interval '30 minutes'), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------------
-- RPC: yönetici ve yedek
-- ---------------------------------------------------------------------------

create function public.admin_set_invite(code text) returns void
language plpgsql security definer set search_path = public as $$
declare c text := public.trim_ws(code);
begin
  perform public.require_admin();
  if c is null or c = '' then raise exception 'invalid'; end if;
  insert into public.settings (id, invite_code) values (1, c)
  on conflict (id) do update set invite_code = excluded.invite_code;
end $$;

create function public._remap_players(pl jsonb, keep_id uuid, drop_id uuid) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(q.v order by q.o), '[]'::jsonb)
  from (
    select v, min(o) as o from (
      select case when e = to_jsonb(drop_id::text) then to_jsonb(keep_id::text) else e end as v, o
      from jsonb_array_elements(pl) with ordinality as x(e, o)
    ) z group by v
  ) q
$$;

create function public._remap_teams(tms jsonb, keep_id uuid, drop_id uuid) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_set(e, '{players}', public._remap_players(e->'players', keep_id, drop_id)) order by o), '[]'::jsonb)
  from jsonb_array_elements(tms) with ordinality as x(e, o)
$$;

create function public.admin_merge_players(keep_id uuid, drop_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare keep public.players%rowtype; dropp public.players%rowtype; inherited uuid;
begin
  perform public.require_admin();
  if keep_id = drop_id then raise exception 'invalid'; end if;
  select * into keep from public.players x where x.id = keep_id and x.deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  select * into dropp from public.players x where x.id = drop_id and x.deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if keep.user_id is not null and dropp.user_id is not null then raise exception 'conflict'; end if;
  update public.matches x set teams = public._remap_teams(x.teams, keep_id, drop_id), updated_at = now()
    where x.teams::text like '%' || drop_id::text || '%';
  update public.turns x set player_id = keep_id where x.player_id = drop_id;
  update public.tournaments x set teams = public._remap_teams(x.teams, keep_id, drop_id), updated_at = now()
    where x.teams::text like '%' || drop_id::text || '%';
  inherited := dropp.user_id;
  update public.players x set user_id = null, deleted_at = now() where x.id = drop_id;
  if keep.user_id is null and inherited is not null then
    update public.players x set user_id = inherited where x.id = keep_id;
  end if;
end $$;

create function public.admin_delete_player(player_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pid text := player_id::text;
begin
  perform public.require_admin();
  perform 1 from public.players x where x.id = player_id and x.deleted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.matches m, jsonb_array_elements(m.teams) tm where tm->'players' @> to_jsonb(pid))
     or exists (select 1 from public.turns t where t.player_id = admin_delete_player.player_id)
     or exists (select 1 from public.tournaments tt, jsonb_array_elements(tt.teams) tm where tm->'players' @> to_jsonb(pid)) then
    raise exception 'conflict';
  end if;
  update public.players x set deleted_at = now(), user_id = null where x.id = player_id;
end $$;

create function public.list_players() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_member();
  return coalesce((select jsonb_agg(public.player_json(p) order by p.created_at, p.id)
    from public.players p where p.deleted_at is null), '[]'::jsonb);
end $$;

create function public.export_all() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_member();
  return jsonb_build_object(
    'exported_at', public.iso(now()),
    'players', coalesce((select jsonb_agg(public.player_json(p) order by p.created_at, p.id) from public.players p), '[]'::jsonb),
    'matches', coalesce((select jsonb_agg(public.match_json(m) order by m.played_at, m.id) from public.matches m), '[]'::jsonb),
    'tournaments', coalesce((select jsonb_agg(public.tournament_json(t) order by t.created_at, t.id) from public.tournaments t), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- Yetkiler (Supabase varsayılan otomatik yetkilerine güvenilmez)
-- ---------------------------------------------------------------------------

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant usage on schema public to anon, authenticated;

revoke all on all tables in schema public from public, anon, authenticated;
grant select on public.members, public.settings, public.players, public.matches, public.turns,
  public.tournaments, public.tournament_claims to authenticated;
grant update (name, emoji, color) on public.players to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.ping() to anon, authenticated;
-- RLS ilkeleri çağıran rolle çalışır, bu yüzden:
grant execute on function public.is_member(), public.is_admin(), public.norm_name(text) to authenticated;
grant execute on function
  public.my_session(),
  public.join_league(text, text),
  public.list_players(),
  public.create_player(jsonb),
  public.update_player(uuid, jsonb),
  public.claim_player(uuid),
  public.create_own_player(text, text, text),
  public.list_matches(),
  public.save_match(jsonb),
  public.delete_match(uuid),
  public.list_tournaments(),
  public.create_tournament(jsonb),
  public.cancel_tournament(uuid),
  public.report_tournament_match(jsonb),
  public.claim_slot(uuid, text),
  public.list_claims(uuid),
  public.admin_set_invite(text),
  public.admin_merge_players(uuid, uuid),
  public.admin_delete_player(uuid),
  public.export_all()
to authenticated;
