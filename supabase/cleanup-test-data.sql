-- Canlı projedeki test verisini siler: kullanıcı adı ya da oyuncu adı 'test_' ile başlayanlar.
-- Yayından önce elle çalıştırılır (ör. SQL editörü ya da `npx supabase db query --remote -f supabase/cleanup-test-data.sql`).
-- Tek transaction; önce silinecek sayılar gösterilir. Gerçek veriye dokunmaz:
--   * test kullanıcıları: auth.users (e-postası test_ kullanıcı adından türeyenler) ve members
--   * test oyuncuları: adı test_ ile başlayanlar
--   * yalnız bu oyuncuların geçtiği ya da test kullanıcılarının oluşturduğu maçlar (turlarıyla)
--   * test oyuncularının ya da test kullanıcılarının turnuvaları (claim kayıtlarıyla)
-- Not: LIKE içindeki ters bölü '_' karakterini düz harf yapar.

begin;

create temp table _t_users on commit drop as
  select id from auth.users
  where email like 'u746573745f%@example.com'                       -- 'test_' önekinin hex'i
     or id in (select user_id from public.members where username_key like 'test\_%');

create temp table _t_players on commit drop as
  select id from public.players
  where lower(name) like 'test\_%' or user_id in (select id from _t_users);

create temp table _t_matches on commit drop as
  select m.id from public.matches m
  where m.created_by in (select id from _t_users)
     or exists (select 1 from jsonb_array_elements(m.teams) tm, jsonb_array_elements_text(tm->'players') pid
                where pid::uuid in (select id from _t_players))
     or exists (select 1 from public.turns t where t.match_id = m.id and t.player_id in (select id from _t_players));

create temp table _t_tournaments on commit drop as
  select t.id from public.tournaments t
  where t.created_by in (select id from _t_users)
     or exists (select 1 from jsonb_array_elements(t.teams) tm, jsonb_array_elements_text(tm->'players') pid
                where pid::uuid in (select id from _t_players));

select (select count(*) from _t_users) as auth_users,
       (select count(*) from public.members where user_id in (select id from _t_users)) as members,
       (select count(*) from _t_players) as players,
       (select count(*) from _t_matches) as matches,
       (select count(*) from public.turns where match_id in (select id from _t_matches)) as turns,
       (select count(*) from _t_tournaments) as tournaments,
       (select count(*) from public.tournament_claims where tournament_id in (select id from _t_tournaments)
          or user_id in (select id from _t_users)) as claims;

delete from public.matches where id in (select id from _t_matches);        -- turns: on delete cascade
delete from public.tournaments where id in (select id from _t_tournaments); -- claims: cascade, maçlar: set null
delete from public.players where id in (select id from _t_players);
delete from auth.users where id in (select id from _t_users);               -- members: cascade

commit;
