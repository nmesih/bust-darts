-- QA paket 2 (Q4, Q6, Q10, Q12). Yalniz create or replace ve yeni bir hook fonksiyonu; imzalar degismedigi icin grant'lar korunur.

-- Q10: uc dartla atilamayan turlar (163, 166, 169, 172, 173, 175, 176, 178, 179) 'invalid'.
-- js/game.js IMPOSSIBLE_SCORES ve js/store-memory.js checkMatch ile ayni. Geri kalani paket 1 ile ayni.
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
exception when others then
  raise exception 'invalid';
end $$;

-- Q4: turnuvayi yalniz kuran ya da yonetici iptal eder.
create or replace function public.cancel_tournament(tid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := public.require_member(); maker uuid; found_ boolean;
begin
  select x.created_by, true into maker, found_ from public.tournaments x where x.id = tid for update;
  if not coalesce(found_, false) then raise exception 'not_found'; end if;
  if maker is distinct from uid and not public.is_admin() then raise exception 'forbidden'; end if;
  update public.tournaments x set status = 'cancelled', updated_at = now() where x.id = tid and x.status = 'active';
end $$;

-- Q12: davet kodu buyuk/kucuk harf duyarsiz ve bosluklari kirpilmis karsilastirilir.
create or replace function public.join_league(invite_code text, username text) returns jsonb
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
  if real_code is null or upper(public.trim_ws(coalesce(invite_code, ''))) <> upper(public.trim_ws(real_code)) then
    raise exception 'invalid_invite';
  end if;
  begin
    insert into public.members (user_id, username) values (uid, uname);
  exception when unique_violation then
    raise exception 'taken';
  end;
  return public.session_json(uid);
end $$;

-- Q6: Supabase Auth "Before User Created" hook'u. Davet kodu (signUp options.data.invite) dogru degilse hesap hic acilmaz.
-- Sozlesme: girdi {"user": {..., "user_metadata": {...}}, "metadata": {...}}; izin icin '{}' doner,
-- ret icin {"error": {"http_code": 403, "message": "..."}} doner.
-- security definer: sahibi (postgres) settings'i RLS'e takilmadan okur; supabase_auth_admin'e tablo yetkisi gerekmez.
create or replace function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  given text := event->'user'->'user_metadata'->>'invite';
  real_code text;
begin
  select s.invite_code into real_code from public.settings s where s.id = 1;
  if real_code is not null and given is not null
     and upper(public.trim_ws(given)) = upper(public.trim_ws(real_code)) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'invalid_invite'));
end $$;

revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
-- Auth sunucusu hook fonksiyonunu cagirabilsin diye sema kullanim izni (Supabase hook dokumanindaki gibi).
grant usage on schema public to supabase_auth_admin;
