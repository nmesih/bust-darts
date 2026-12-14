# Bust Lig ve Turnuva İş Planı

> **Ajanlar için:** GEREKLİ ALT SKILL: Bu planı görev görev uygulamak için superpowers:subagent-driven-development kullan. Adımlar onay kutusu (`- [ ]`) biçiminde.

**Hedef:** Tek maçlık skor tutucu Bust'ı; hesaplı, ortak kayıtlı, istatistikli, takım kurucu, avatar ve eleme turnuvası olan bir ofis ligine çevirmek.

**Mimari:** Ön yüz derlemesiz ES module olarak GitHub Pages'te kalıyor. Saf mantık (`game`, `stats`, `teams`, `bracket`) DOM'dan ve ağdan ayrı tutuluyor, Node ile test ediliyor. Veri katmanı tek bir `store` arayüzünün arkasında duruyor: `MemoryStore` (geliştirme/e2e, localStorage destekli) ve `SupabaseStore` (canlı). Aynı sözleşme testleri ikisinde de koşuyor. Maç her zaman telefonda oynanıyor, sonuç `sync` sırasıyla gönderiliyor.

**Teknoloji:** Vanilla JS (ES2022 module), supabase-js v2 (`vendor/` altında sabit kopya), Supabase (Postgres + RLS + RPC + Auth + Edge Function), `node --test`, Playwright (`@playwright/test`, yalnız devDependency), GitHub Actions.

**Tasarım:** `docs/superpowers/specs/2026-12-14-lig-ve-turnuva-design.md` (her görevde birlikte okunur).

## Genel Kısıtlar

- Tamamen ücretsiz: Supabase Free, GitHub Pages, GitHub Actions.
- Derleme adımı yok. `package.json` yalnız test araçları için var, sitenin çalışması ona bağlı değil.
- Repoda gizli bilgi yok: `service_role` anahtarı, davet kodu, şifre, DB şifresi repoya ve istemciye girmez. Supabase URL ve `anon` anahtarı `js/config.js` içinde açık durabilir.
- Arayüz Türkçe, telefon öncelikli (375x812 ve kısa ekran), mevcut görsel dil (`:root` renkleri, Barlow / Barlow Condensed, `board()` SVG, takım renkleri `COL`/`TX`) korunur.
- Hiçbir metinde, yorumda ya da commit mesajında em dash (—) kullanılmaz.
- Tüm yollar göreli (`./js/...`): site `https://nmesih.github.io/bust-darts/` altında.
- Maç oynamak hiçbir noktada ağa beklemez.
- Hafta filtresi yok: tablo dönemleri yalnız `month` ve `all`, saat dilimi `Europe/Istanbul`.
- Galibiyet % sıralama eşiği: dönem içinde 3 maç. Dengeli kurucu veri eşiği: 5 tur.
- "Oynatıyor" kaydı 30 dakika sonra geçersiz.
- Canlı Supabase'te test verisi her zaman `test_` önekli kullanıcı adı ve oyuncu adıyla oluşturulur.
- Her commit mesajı şu satırla biter: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` (Sonnet ajanı yazıyorsa).
- `git push` yapılmaz. Yayın Mesih'in onayıyla en sonda yapılır.

## İnceleme Odağı

Tasarımın ima ettiği ama tek tek görevlerin olağan testlerinin kaçırabileceği, kullanıcıyı en çok ısıracak durumlar (her biri sahibi olan görevde test olarak eklendi):

1. **Maç bitti, internet yok, uygulama kapatıldı ve sonra açıldı:** sıradaki maç kaybolmaz, bağlantı gelince gider. (Görev 7: `queue survives reload`)
2. **Aynı oyuncu iki takıma ya da aynı takıma iki kez seçilmek istenir:** seçici izin vermez. (Görev 10: e2e `player cannot be picked twice`)
3. **Büyük/küçük harf ve Türkçe İ/ı farkıyla aynı kullanıcı adı ya da oyuncu adı:** "alınmış" sayılır. (Görev 5: `normalizeName`; Görev 6: sözleşme `duplicate names differ only by case`)
4. **Telefonda eski sürümden kalan yarım `dart.game`:** uygulama çökmez, "bitir ya da at" sorar; bitirilirse oyuncular misafir olarak eşlenir. (Görev 10: e2e `legacy game prompt`)
5. **Gönderilmiş bir maç sonuç ekranında geri alınır, sonra sayfa yenilenir:** sunucudaki kopya silinmiş kalır, maç yeniden bitince aynı id ile geri yazılır, tabloda çift sayılmaz. (Görev 7: `undo after send deletes then resaves`)

---

## Dosya Haritası

```
index.html                 # kabuk: meta, CSS, #app, #flash, #modal, <script type="module" src="./js/app.js">
js/config.js               # SUPABASE_URL, SUPABASE_ANON_KEY, pickStore()
js/util.js                 # $, esc, ls, buzz, uuid, normalizeName, COL, TX
js/game.js                 # maç motoru (saf)
js/avatars.js              # EMOJIS, COLORS, randomAvatar, avatarHtml
js/stats.js                # istatistik (saf)
js/teams.js                # takım kurucu (saf)
js/bracket.js              # turnuva ağacı (saf)
js/store-memory.js         # MemoryStore
js/store-supabase.js       # SupabaseStore
js/sync.js                 # önbellek + gönderim sırası
js/ui/shell.js             # sekmeler, durum çizgisi, modal, flash, yönlendirme
js/ui/auth.js              # giriş, kayıt, sahiplenme, avatar seçici, ana ekran ipucu
js/ui/play.js              # kurulum (oyuncu seçici, takım kurucu), maç ve sonuç ekranı
js/ui/table.js             # tablo, oyuncu kartı
js/ui/me.js                # Ben, yedek, yönetici araçları
js/ui/tournament.js        # turnuva ekranları
js/app.js                  # açılış: store seç, sync başlat, shell'i çiz
vendor/supabase.js         # supabase-js v2 ESM sabit kopya
sw.js                      # yalnız aynı origin önbellek, yeni dosyalar
supabase/migrations/*.sql
supabase/functions/admin-reset-password/index.ts
supabase/cleanup-test-data.sql
.github/workflows/keepalive.yml
package.json, playwright.config.js
tests/unit/*.test.js       # node --test
tests/contract/store.contract.js  # her iki store için ortak sözleşme
tests/e2e/*.spec.js        # Playwright, ?store=memory
tests/db/*.test.js         # canlı Supabase, test_ verisiyle
```

## Ortak Veri Şekilleri (tüm görevler bunlara uyar)

```js
// Player
{ id: uuid, name: string, emoji: string, color: string, user_id: uuid|null, created_by: uuid|null, deleted_at: string|null }

// MatchRecord
{ id: uuid, played_at: ISOString, start_score: int,
  teams: [{ name: string, players: [playerId], tteam?: int }],   // tteam: turnuva takım indeksi
  winner_team: int, created_by: uuid|null,
  tournament_id: uuid|null, tournament_slot: string|null,         // slot: "r1m0", "r2m1", ...
  deleted_at: ISOString|null,
  turns: [{ seq: int, team: int, player_id: uuid, round: int, score: int, bust: bool, finish: bool }] }

// Tournament
{ id: uuid, name: string, start_score: int, final_best_of: 1|3,
  teams: [{ name: string, players: [playerId] }],
  draw: { size: int, pairs: [[int|null, int|null]] },   // ilk tur, pairs[i] = r1m{i}
  status: 'active'|'done'|'cancelled', champion_team: int|null, created_by: uuid, created_at: ISOString }

// Session
{ userId: uuid, username: string, isAdmin: bool, playerId: uuid|null }

// StoreError: class StoreError extends Error { code } ; code ∈
//   'offline' | 'auth' | 'taken' | 'invalid_invite' | 'forbidden' | 'conflict' | 'not_found' | 'invalid'
```

## Store Arayüzü (Görev 6'da tanımlanır, Görev 16'da Supabase ile uygulanır)

Tüm metotlar async.
- Oturum: `session() -> Session|null`, `signUp(username, password, inviteCode) -> Session`, `signIn(username, password) -> Session`, `signOut()`
- Oyuncu: `listPlayers() -> Player[]` (silinmemişler), `createPlayer({id,name,emoji,color}) -> Player`, `updatePlayer(id, {name?,emoji?,color?}) -> Player`, `claimPlayer(playerId) -> Player`, `createOwnPlayer({name,emoji,color}) -> Player`
- Maç: `listMatches() -> MatchRecord[]` (silinmişler dahil, `deleted_at` dolu), `saveMatch(rec) -> void` (id'ye göre idempotent, silinmişse geri açar), `deleteMatch(id) -> void`
- Turnuva: `listTournaments() -> Tournament[]`, `createTournament(t) -> Tournament` (aktif varsa `conflict`), `cancelTournament(id)`, `reportTournamentMatch(rec) -> {accepted: bool}`, `claimSlot(tid, slot)`, `listClaims(tid) -> [{slot, user_id, username, claimed_at}]`
- Yönetici: `resetPassword(username, newPassword)`, `setInviteCode(code)`, `mergePlayers(keepId, dropId)`, `deletePlayer(id)` (maçı varsa `conflict`)
- `exportAll() -> { exported_at, players, matches, tournaments }`

---

### Görev 1: Test altyapısı ve maç motorunun ayrılması

**Dosyalar:**
- Oluştur: `package.json`, `playwright.config.js`, `js/util.js`, `js/game.js`, `tests/unit/game.test.js`, `tests/e2e/smoke.spec.js`
- Değiştir: `index.html` (motor fonksiyonları `js/game.js`'ten import edilir; script `type="module"` olur)

**Arayüzler:**
- Üretir (`js/util.js`): `$`, `esc`, `ls`, `buzz`, `uuid()` (`crypto.randomUUID`), `normalizeName(s) -> string` (trim, iç boşlukları teke indir, `toLocaleLowerCase('tr')`), `COL`, `TX`
- Üretir (`js/game.js`):
  - `newGame(start: int, teams: [{name, players:[{id, name}]}], starter: int) -> GameState`. GameState bugünkü `S` ile aynı şekil, ek olarak oyuncularda `id`, takımlarda `c` (renk indeksi = takım sırası).
  - `submit(S, v: int) -> 'invalid'|'turn'|'bust'|'win'` (S'yi yerinde değiştirir, `hist` anlık görüntüsü bugünkü gibi)
  - `undo(S) -> GameState|null`
  - `toMatchRecord(S, { id, playedAt, createdBy, tournamentId=null, tournamentSlot=null, tteams=null }) -> MatchRecord` (seq = log sırası, team = e.t, player_id = oyuncu id, round = e.r, score = e.v, bust = !!e.bust, finish = !!e.win)

- [ ] **Adım 1:** `package.json` oluştur: `"type":"module"`, scripts `"test": "node --test tests/unit/"`, `"e2e": "playwright test"`, devDependency `@playwright/test` (yerelde kurulu Chromium 1259 ile uyumlu sürüm; `ls ~/Library/Caches/ms-playwright`). `npm install`. `node_modules/` için `.gitignore`.
- [ ] **Adım 2:** `playwright.config.js`: `webServer: { command: 'python3 -m http.server 4173', port: 4173, reuseExistingServer: true }`, `use: { baseURL: 'http://localhost:4173/', viewport: { width: 375, height: 812 }, serviceWorkers: 'block' }`, yalnız chromium.
- [ ] **Adım 3: Başarısız testleri yaz** (`tests/unit/game.test.js`):
  - `bust leaves remaining unchanged and passes turn`: başlangıç 61, A takımı 40 atar (rem 21), B atar, A 40 atar → `'bust'`, A rem 21, `S.ti` B takımı, o oyuncunun `busts` 1.
  - `exact zero wins`: rem 40 iken 40 → `'win'`, `S.winner` = takım, `S.screen==='end'`.
  - `over 180 is invalid`: 181 → `'invalid'`, log değişmez.
  - `players rotate inside team and round increments after starter`: 2 takım x 2 oyuncu, 4 tur sonrası sıra A1,B1,A2,B2 ve `round===3` ... (bugünkü `submit` davranışıyla birebir).
  - `undo restores previous state including after win`.
  - `toMatchRecord maps log to turns`: 3 turluk oyunda `turns` uzunluğu 3, son tur `finish:true`, `winner_team` doğru, `player_id`'ler oyuncu id'leri.
- [ ] **Adım 4:** `npm test` → FAIL (modül yok).
- [ ] **Adım 5:** `js/util.js` ve `js/game.js`'i `index.html` içindeki mevcut `startGame/submit/undo` mantığından taşıyarak yaz (DOM, flash, buzz, render çağrıları `index.html`'de kalır; `submit` dönüş değerine göre flash/buzz yapılır).
- [ ] **Adım 6:** `index.html`: script'i `type="module"` yap, motoru import et, davranış aynı kalsın. `window.claude?.hot` satırları kaldırılabilir (artifact dönemi kalıntısı).
- [ ] **Adım 7:** `tests/e2e/smoke.spec.js`: `legacy flow still works`: kurulum → başlat → 180, 180 (bust önizlemesi "Bust olur" görünür) → bitiş → "Kazanan" ekranı → "Son turu geri al" maç ekranına döner → sayfa yenilenince devam.
- [ ] **Adım 8:** `npm test` ve `npm run e2e` → PASS.
- [ ] **Adım 9:** Commit: `Maç motoru js/game.js'e ayrıldı, test altyapısı`.

---

### Görev 2: Avatarlar ve istatistik

**Dosyalar:** Oluştur `js/avatars.js`, `js/stats.js`, `tests/unit/stats.test.js`, `tests/unit/avatars.test.js`

**Arayüzler:**
- Üretir (`avatars.js`): `EMOJIS: string[]` (≈40, tasarımdaki örnek seti kapsasın), `COLORS: string[]` (8 hex, koyu zeminde okunur), `randomAvatar(rng=Math.random) -> {emoji, color}`, `avatarHtml(player, size='sm'|'md'|'lg') -> string` (renkli daire içinde emoji, `aria-hidden`)
- Üretir (`stats.js`):
  - `periodFilter(matches, period: 'month'|'all', now: Date) -> MatchRecord[]` (silinmişleri her zaman atar; `month` = `played_at`'in Europe/Istanbul takvim ayı `now` ile aynı)
  - `playerStats(matches, playerId) -> { played, wins, winPct, turns, total, avg, best, finishes, busts, t100, t140, form: ('W'|'L')[] }` (form: en yeni 5, yeniden eskiye; avg 1 ondalık yuvarlanmamış sayı döner, gösterim UI'da)
  - `leaderboard(matches, players, period, now) -> { ranked: Row[], few: Row[] }` (Row = `{ player, ...playerStats }`; maçı olmayan oyuncu hiç yok; `ranked`: played ≥ 3, winPct azalan, eşitlikte avg azalan; `few`: played < 3, played azalan)
  - `playerMatches(matches, playerId) -> MatchRecord[]` (yeniden eskiye)

- [ ] **Adım 1: Başarısız testler:** kural tanımları tasarım §7'den birebir:
  - `bust turns count in turns but not total, best, t100`.
  - `t140 counts also in t100`: skorlar [100, 140, 99] → t100 2, t140 1.
  - `wins go to every player of winning team`.
  - `finishes counts only finishing turn player`.
  - `deleted matches never count`.
  - `month filter uses Istanbul time`: `played_at: '2026-11-30T22:30:00Z'` (İstanbul'da 1 Aralık 01:30) `now = 2026-12-14` iken `month` içinde.
  - `leaderboard splits by 3 match threshold and breaks ties by avg`.
  - `form newest first max 5`.
  - `randomAvatar returns members of lists`; `avatarHtml escapes nothing unsafe` (emoji listeden geldiği için sadece listede olmayan değerde boş daire döner).
- [ ] **Adım 2:** `npm test` → FAIL.
- [ ] **Adım 3:** Uygula. Ay karşılaştırması için `Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul', year:'numeric', month:'2-digit' })`.
- [ ] **Adım 4:** `npm test` → PASS.
- [ ] **Adım 5:** Commit: `İstatistik ve avatar modülleri`.

---

### Görev 3: Takım kurucu

**Dosyalar:** Oluştur `js/teams.js`, `tests/unit/teams.test.js`

**Arayüzler:**
- Üretir: `ratingsFrom(matches) -> Map<playerId, number|null>` (tüm zamanlar, silinmemiş; tur sayısı < 5 ise null), `buildTeams(playerIds: string[], teamCount: int, mode: 'random'|'balanced', ratings: Map, rng=Math.random) -> string[][]`
- Kurallar: takım boyları en fazla 1 farklı; null puanlılar puanlıların medyanı sayılır, kimsenin puanı yoksa hepsi eşit; `balanced` takım toplam puanlarının en büyük-en küçük farkını en aza indirmeye çalışır (sırala + yılan dağıtımı + iyileştiren ikili takaslar), eşit puanlılar arasında `rng` ile karıştırarak farklı sonuç üretebilir.

- [ ] **Adım 1: Başarısız testler:**
  - `sizes differ by at most one`: 7 oyuncu, 3 takım → boylar {3,2,2}.
  - `every player appears exactly once`.
  - `balanced beats naive split`: puanlar [80,70,40,30] 2 takım → toplam fark ≤ 20 (ör. {80,30} vs {70,40}).
  - `null ratings use median`: [60, null, 40, null] → hata yok, fark ≤ 20.
  - `balanced reshuffle can differ`: 4 eşit puanlı oyuncu, farklı `rng` tohumları en az iki farklı sonuç.
  - `teamCount larger than players throws`.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Takım kurucu`.

---

### Görev 4: Turnuva ağacı

**Dosyalar:** Oluştur `js/bracket.js`, `tests/unit/bracket.test.js`

**Arayüzler:**
- Üretir:
  - `makeDraw(teamCount: int, rng=Math.random) -> { size, pairs }` (size = teamCount'tan büyük-eşit en küçük 2'nin kuvveti; bay sayısı = size - teamCount; her bay ayrı bir çiftte `[t, null]`, iki bay asla karşılaşmaz; takımlar ve çift sırası karıştırılır). teamCount < 3 ise hata.
  - `roundsOf(size) -> int` (log2), `slotId(round, index) -> "r{round}m{index}"`, `finalSlot(size) -> string`
  - `bracketState(tournament, matches) -> { rounds: Slot[][], champion: int|null }`. Slot = `{ slot, round, teams: [int|null, int|null], bestOf, wins: [int,int], winner: int|null, bye: bool, playable: bool, matchIds: uuid[] }`. Bay'lı slot otomatik kazanılır (`bye:true`). Bir üst tur slotu `rN m⌊i/2⌋`, takımları alt slot kazananlarıdan gelir. Yalnız `tournament_id` eşleşen, silinmemiş maçlar `played_at` sırasıyla sayılır; maçtaki `teams[k].tteam` ile kimin kazandığı bulunur; bestOf=1 ilk maçta, bestOf=3 ilk 2 galibiyette biter, kazanandan sonraki fazladan maçlar sayılmaz. Final slotu bestOf = `final_best_of`, diğerleri 1. `playable` = iki takım belli ve kazanan yok.
  - `canDeleteMatch(tournament, matches, matchId) -> bool` (maç turnuva maçı değilse true; o maçın slotundaki kazanan sonraki turda bir maç oynamışsa false)
  - `seriesLabel(slot) -> string` ("1-0" gibi, bestOf 1 ise boş)

- [ ] **Adım 1: Başarısız testler:**
  - `draw sizes`: 3→4 (1 bay), 5→8 (3 bay), 6→8, 7→8, 8→8 (0 bay), 16→16.
  - `byes never meet and every team appears once` (3..16 tüm sayılar, 50 rastgele tohum).
  - `bye advances automatically`.
  - `winner advances to next round slot`.
  - `final best of three needs two wins` ve `extra matches after decision are ignored`.
  - `champion set when final decided`.
  - `deleted match reopens slot`.
  - `canDeleteMatch false when winner already played next round`.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Turnuva ağacı`.

---

### Görev 5: Kullanıcı adı ve isim kuralları

**Dosyalar:** Değiştir `js/util.js`; Oluştur `tests/unit/names.test.js`

**Arayüzler:**
- Üretir: `validUsername(s) -> bool` (3-20 karakter, harf (Türkçe dahil), rakam, `_`, `.`), `usernameToEmail(username) -> string` (`'u' + hex(UTF-8 bayt(normalizeName(username))) + '@example.com'`; aynı isim farklı yazımı aynı e-postayı verir), `validPlayerName(s) -> bool` (trim sonrası 1-20 karakter), `sameName(a, b) -> bool` (`normalizeName` eşitliği)

- [ ] **Adım 1: Başarısız testler:**
  - `usernameToEmail is case and Turkish insensitive`: `'İlker'`, `'ilker'` aynı; `'Ali'` ile `'ALİ'` aynı (tr küçük harf); `'Ali'` ile `'Alı'` farklı.
  - `usernameToEmail is a valid email`: `/^u[0-9a-f]+@example\.com$/`.
  - `validUsername`: `'test_ali'` geçerli, `'ab'`, `'a b'`, 21 karakter geçersiz.
  - `sameName ignores spaces and case`: `'  Berk  Y '` ile `'berk y'` aynı.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Kullanıcı adı ve isim kuralları`.

---

### Görev 6: Store sözleşmesi ve MemoryStore

**Dosyalar:** Oluştur `js/store-memory.js`, `tests/contract/store.contract.js`, `tests/unit/store-memory.test.js`

**Arayüzler:**
- Tüketir: Görev 4 (`bracketState`, `canDeleteMatch`, `finalSlot`), Görev 5.
- Üretir: `class StoreError`, `createMemoryStore({ storage, inviteCode = 'DENEME', now = () => new Date() }) -> Store` (yukarıdaki Store Arayüzü). `storage` localStorage benzeri (`getItem/setItem`); tüm durum tek anahtar `bust.mem` altında JSON; Node testinde bellek içi sahte storage.
- Memory'ye özel kurallar: ilk kayıt olan kullanıcı admin; şifreler düz tutulur (yalnız geliştirme); `session()` storage'tan okunur.
- `tests/contract/store.contract.js` default export: `runStoreContract(test, makeStore, { prefix })`: `makeStore()` yeni, boş (ya da `prefix`'li verileri izole) bir store döner. Sözleşme Görev 16'da Supabase'e karşı da koşar; bu yüzden **oluşturduğu tüm kullanıcı ve oyuncu adları `prefix` ile başlar**.

- [ ] **Adım 1: Sözleşme testleri yaz** (`store.contract.js`), her biri bağımsız:
  - `signUp rejects wrong invite` (`invalid_invite`), `signUp rejects taken username` (`taken`, farklı büyük-küçük harfle de), `signIn wrong password` (`auth`), `session persists after signIn`.
  - `duplicate names differ only by case`: `createPlayer` aynı isim farklı harf → `taken`.
  - `claimPlayer links guest`: sahiplenmeden sonra `user_id` dolu, ikinci sahiplenme `conflict`, zaten oyuncusu olan kullanıcı `conflict`.
  - `owned player avatar only by owner or admin` (`forbidden`); `guest avatar by anyone`.
  - `saveMatch idempotent`: aynı id iki kez → `listMatches` 1 kayıt; `deleteMatch` sonra `saveMatch` → geri açılır, `deleted_at` null.
  - `createTournament conflict when active exists`.
  - `reportTournamentMatch accepts first, rejects decided slot`: ikinci kayıt `{accepted:false}`, maç yine kaydedilir ama `tournament_id` ve `tournament_slot` null.
  - `final decides champion and status done`.
  - `deleteMatch conflict when winner played later` (`canDeleteMatch` false iken `conflict`).
  - `claims expire after 30 minutes` (`now` enjekte edilir; Supabase koşusunda bu test atlanabilir, `opts.skipTime`).
  - `admin only operations` (`forbidden`): `resetPassword`, `setInviteCode`, `mergePlayers`, `deletePlayer`.
  - `mergePlayers rewrites match player ids`, `deletePlayer conflict when has matches`.
  - `exportAll has all collections`.
- [ ] **Adım 2:** `tests/unit/store-memory.test.js` sözleşmeyi MemoryStore ile koşar. `npm test` → FAIL.
- [ ] **Adım 3:** `js/store-memory.js` uygula.
- [ ] **Adım 4:** `npm test` → PASS.
- [ ] **Adım 5:** Commit: `Store sözleşmesi ve MemoryStore`.

---

### Görev 7: Senkron katmanı (önbellek + gönderim sırası)

**Dosyalar:** Oluştur `js/sync.js`, `tests/unit/sync.test.js`

**Arayüzler:**
- Tüketir: Store (Görev 6), `sameName`.
- Üretir: `createSync({ store, storage, now }) -> Sync`:
  - `data -> { players, matches, tournaments, claims, fetchedAt|null }` (açılışta storage önbelleğinden, anahtar `bust.cache`)
  - `refresh() -> Promise<bool>` (başarısızsa false, önbellek kalır)
  - `addPlayer({name, emoji, color}) -> Player` (istemci uuid; hemen `data.players`'a eklenir, sıraya `player` işi girer)
  - `finishMatch(rec)` (hemen `data.matches`'a eklenir, sıraya `match` işi; turnuva maçıysa `tmatch` işi)
  - `retractMatch(id)` (sıradaki iş varsa siler; gönderilmişse `delete` işi)
  - `pending() -> int` (bekleyen maç işleri), `flush() -> Promise<{sent, failed, rejected:[matchId]}>`, `onChange(fn)`
  - Sıra storage'ta (`bust.queue`), işler sırayla; `player` işi gönderilirken aynı isimli (sameName) oyuncu sunucuda varsa yeni oyuncu oluşturulmaz, sıradaki maçlardaki id'ler o oyuncunun id'sine çevrilir. `offline` hatasında durur, diğer hatalarda işi atıp `failed`'a yazar (sonsuz döngü yok). `tmatch` `{accepted:false}` dönerse id `rejected`'a eklenir.

- [ ] **Adım 1: Başarısız testler** (MemoryStore + çevrimdışı olabilen sarmalayıcı ile):
  - `queue survives reload`: offline iken `finishMatch`, yeni `createSync` aynı storage ile → `pending()===1`, online olunca `flush` → `sent 1`, store'da maç var.
  - `offline new player merges with existing same name`.
  - `undo after send deletes then resaves`: gönder → `retractMatch` → `flush` (sunucuda silinmiş) → aynı id ile `finishMatch` → `flush` → `listMatches` silinmemiş 1 kayıt, `leaderboard`'da maç 1 sayılır.
  - `refresh failure keeps cache`.
  - `rejected tournament result reported`.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Önbellek ve gönderim sırası`.

---

### Görev 8: Uygulama kabuğu ve store seçimi

**Dosyalar:** Oluştur `js/config.js`, `js/app.js`, `js/ui/shell.js`; Değiştir `index.html` (yalnız kabuk + CSS kalır, ekran kodu `js/ui/*`'a taşınır; mevcut kurulum/maç/sonuç ekranları şimdilik `js/ui/play.js`'e olduğu gibi taşınır)

**Arayüzler:**
- `config.js`: `SUPABASE_URL = ''`, `SUPABASE_ANON_KEY = ''` (Görev 15'te doldurulur), `pickStore(location, storage) -> Store` (`?store=memory` ya da URL/anahtar boşsa MemoryStore; `&reset=1` memory durumunu siler; aksi halde SupabaseStore dinamik import)
- `shell.js`: `mountShell({ sync, store, session })`, `go(tab: 'play'|'table'|'tournament'|'me', params?)`, `modal(title, text, buttons)`, `flash(big, small)`, durum çizgisi: çevrimdışı, "N maç gönderilmeyi bekliyor", tablo için "Son güncelleme: <saat>, güncel değil" (`fetchedAt` 10 dakikadan eskiyse ve son refresh başarısızsa).
- Sekme çubuğu altta, maç ekranında gizli (maç ekranı bugünkü gibi tam ekran).
- `app.js`: store seç, `session()` yoksa auth ekranı (Görev 9), varsa shell + `sync.refresh()` + `flush()`; `online`, `visibilitychange` ve 30 sn aralıkla `flush`.

- [ ] **Adım 1:** e2e `tests/e2e/shell.spec.js` başarısız testi: `tabs switch and status shows pending` (memory store'a test yardımcısıyla oturum açılmış durum; `?store=memory&reset=1`, kayıt UI'ı henüz yoksa `localStorage` ön yüklemesiyle), çevrimdışı (`context.setOffline(true)`) iken durum çizgisinde "Çevrimdışı".
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** `npm run e2e` (smoke dahil) PASS.
- [ ] **Adım 5:** Commit: `Uygulama kabuğu, sekmeler, durum çizgisi`.

---

### Görev 9: Giriş, kayıt, sahiplenme, avatar seçici

**Dosyalar:** Oluştur `js/ui/auth.js`, `tests/e2e/auth.spec.js`

**Arayüzler:**
- Tüketir: Store, `avatars.js`, `validUsername`, `validPlayerName`.
- Üretir: `renderAuth(root, { store, onDone })`, `avatarPicker({ current, onPick }) -> HTMLElement` (Görev 10 ve 12 de kullanır).

Davranış (tasarım §6.1): `#davet=KOD` hash'ten okunur, `localStorage['bust.invite']`'a yazılır, `history.replaceState` ile hash silinir. Kayıt: kullanıcı adı, şifre (en az 6), davet kodu (doluysa gizli). Sonra "Listede zaten var mısın?" (sahibi olmayan oyuncular, avatarlarıyla) → seç = `claimPlayer`, "Hayır, yeniyim" = `createOwnPlayer` (varsayılan ad kullanıcı adı; çakışırsa ad girmesi istenir) → avatar seçici (sahiplenilende mevcut avatar seçili). Standalone değilse (`matchMedia('(display-mode: standalone)')` ve `navigator.standalone`) tek seferlik "Ana ekrana ekle" ipucu (`bust.a2hs` ile bir kez).

- [ ] **Adım 1: Başarısız e2e:** `signup with invite link claims guest and picks avatar` (önce memory store'a misafir "test_Berk" ön yüklenir; `#davet=DENEME` ile aç; kayıt; Berk seç; avatar değiştir; Ben sekmesinde avatar görünür), `wrong invite shows error`, `login persists after reload`, `name collision asks for another name`.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Giriş, kayıt ve avatar seçici`.

---

### Görev 10: Oyna: oyuncu seçici, takım kurucu, maç ve sonuç

**Dosyalar:** Değiştir `js/ui/play.js`; Oluştur `tests/e2e/play.spec.js`

**Arayüzler:**
- Tüketir: `game.js`, `teams.js` (`buildTeams`, `ratingsFrom`), `sync` (`addPlayer`, `finishMatch`, `retractMatch`, `data`), `avatarPicker`, `avatarHtml`.
- Üretir: `renderPlay(root, ctx)`, `startMatch(ctx, { start, teams, tournament?: { id, slot, tteams } })` (Görev 13 turnuva maçını bununla başlatır; maç bitince `ctx.onMatchEnd(rec)` çağrılır).

Davranış (tasarım §6.3-6.5, §8.6):
- Kurulum: başlangıç sayısı aynı; takım başına oyuncu kutusu = seçici (arama, avatar+isim, o kurulumda seçili olanlar devre dışı), "+ Yeni oyuncu" (isim + avatar, `sync.addPlayer`). Takım adı boşsa oyuncu adlarından `"Ali & Berk"`. Son kurulum `dart.cfg` yerine `bust.setup` (oyuncu id'leriyle) hatırlanır.
- "Takım kur" düğmesi: kim var listesi (çoklu seçim), takım sayısı (2-4), Rastgele / Dengeli, sonuç kuruluma yerleşir, "Yeniden karıştır".
- Maç ekranı bugünkü gibi + oyuncu adının yanında küçük avatar. Maç durumu `bust.game` (eski `dart.game` değil).
- Bitince `toMatchRecord` → `sync.finishMatch`. Sonuç ekranında "Kaydedildi ✓" / "Gönderilmeyi bekliyor". "Son turu geri al" → `sync.retractMatch` + `undo`.
- Eski sürüm: `dart.game` varsa ve `screen==='game'` ise modal "Eski sürümden yarım maç var: Bitir / At". Bitir → isimler mevcut oyuncularla `sameName` eşlenir, eşleşmeyen misafir oyuncu olarak eklenir, maç devam eder. At → silinir. `dart.cfg`'deki isimler seçicide "Öneriler" olarak görünür (yalnız eşleşmeyenler).

- [ ] **Adım 1: Başarısız e2e:**
  - `pick players, play, result saved and shows in store` (memory store'da maç var).
  - `player cannot be picked twice` (iki takımda aynı oyuncu seçilemez, aynı takımda da).
  - `new player from picker becomes guest with avatar`.
  - `team builder balanced fills setup and reshuffle changes`.
  - `undo on result screen retracts`.
  - `legacy game prompt`: `localStorage['dart.game']` eski şekilli yarım maçla ön yüklü → modal → Bitir → maç ekranı eski skorlarla.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS (smoke testi yeni akışa güncellenir, bust/geri al/yenile kapsamı korunur).
- [ ] **Adım 5:** Commit: `Oyuncu seçici, takım kurucu, maç kaydı`.

---

### Görev 11: Tablo ve oyuncu kartı

**Dosyalar:** Oluştur `js/ui/table.js`, `tests/e2e/table.spec.js`

**Arayüzler:** Tüketir `leaderboard`, `playerStats`, `playerMatches`, `periodFilter`, `avatarHtml`, `bracket` (şampiyonluk sayısı: `status==='done'` turnuvalarda `champion_team` takımındaki oyuncular). Üretir `renderTable(root, ctx)`, `renderPlayerCard(root, ctx, playerId)`.

Davranış (tasarım §6.6-6.7): filtre "Bu ay / Tüm zamanlar" (varsayılan Bu ay; ay boşsa "Bu ay henüz maç yok" + Tüm zamanlar düğmesi). Satır: sıra, avatar, ad, maç, G, %, ort. (1 ondalık), en yüksek, form noktaları. Sütun başlığı ile sıralama. Alt bölüm "Az maç oynayanlar". Satır → kart: tüm istatistikler, 🏆 x N, son maçlar (tarih, takımlar, sonuç, sil düğmesi: `canDeleteMatch` false ise devre dışı + açıklama; silme onay modalıyla `store.deleteMatch` + `sync.refresh`).

- [ ] **Adım 1: Başarısız e2e:** `leaderboard ranks by win pct with 3 match threshold` (memory store'a bilinen maçlar ön yüklenir, beklenen sıra ve değerler), `month filter excludes last month`, `card shows stats and delete removes match from table`.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Lig tablosu ve oyuncu kartı`.

---

### Görev 12: Ben ekranı, yedek ve yönetici araçları

**Dosyalar:** Oluştur `js/ui/me.js`, `tests/e2e/me.spec.js`

Davranış (tasarım §6.7, §6.9, §6.10): kendi kartım (Görev 11 kartı), avatar değiştir, oyuncu adı değiştir (`taken` → hata metni), "Yedeği indir" (`exportAll` → `bust-yedek-YYYY-MM-DD.json` Blob indirmesi), "Çıkış yap" (bekleyen maç varsa uyarı modalı). Yalnız `session.isAdmin`: şifre sıfırla (kullanıcı adı + yeni şifre), davet kodunu değiştir (yeni davet linkini kopyala düğmesiyle göster: `location.origin + location.pathname + '#davet=' + kod`), iki oyuncuyu birleştir (iki seçici + onay), oyuncu sil.

- [ ] **Adım 1: Başarısız e2e:** `rename to existing name shows error`, `backup downloads json with matches`, `admin section hidden for non admin`, `admin merges players and table updates`, `invite link uses current path`.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Ben ekranı, yedek, yönetici araçları`.

---

### Görev 13: Turnuva ekranları

**Dosyalar:** Oluştur `js/ui/tournament.js`, `tests/e2e/tournament.spec.js`

**Arayüzler:** Tüketir `makeDraw`, `bracketState`, `seriesLabel`, `canDeleteMatch`, `startMatch` (Görev 10), `store.createTournament / cancelTournament / claimSlot / listClaims / reportTournamentMatch` (sync `tmatch` işi üzerinden), takım kurucu. Üretir `renderTournament(root, ctx)`.

Davranış (tasarım §6.8): aktif yoksa "Yeni turnuva" + "Şampiyonlar" listesi (ad, tarih, şampiyon takım ve avatarlar). Yeni: ad, başlangıç sayısı, en az 3 takım (elle ya da takım kurucu), final "Tek maç / 3'te 2", "Kura çek" → önizleme ağacı → "Başlat" (`createTournament`). Ağaç: tur sütunları, dar ekranda yatay kaydırma; slot kartı takımlar, avatarlar, seri skoru, "Başlat" (playable ise), başka biri oynatıyorsa "<kullanıcı> oynatıyor" + "Yine de başlat" onayı. Başlat → `claimSlot` (çevrimdışıysa atla) → `startMatch` (2 takım, tteams). Bitince sync `tmatch`; `rejected` dönerse flash "Bu eşleşme başka telefonda bitmiş, maç lig maçı olarak kaydedildi". Final kararında şampiyon ekranı (kutlama animasyonu, `prefers-reduced-motion`'a saygılı). Menü: "Turnuvayı iptal et" onaylı.

- [ ] **Adım 1: Başarısız e2e:** `five team tournament plays to champion` (3 bay, final 3'te 2 ile 1-1 sonra 2-1; şampiyon ekranı; Şampiyonlar listesinde; şampiyon oyuncunun kartında 🏆 x1), `second phone sees playing claim` (iki sayfa, aynı memory storage değil: claim'i store'a ön yükleyerek), `cancel keeps league matches`, `delete blocked when winner played next round`.
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Turnuva modu`.

---

### Görev 14: Service worker

**Dosyalar:** Değiştir `sw.js`; Oluştur `tests/e2e/offline.spec.js`

- `CACHE = 'bust-v3'`. `SHELL` listesine tüm `js/**` ve `vendor/supabase.js` eklenir (liste elle tutulur; bir dosya eklenip listeye yazılmazsa test yakalar).
- `fetch`: yalnız `new URL(e.request.url).origin === self.location.origin` olan GET'ler önbelleğe; diğerleri (Supabase, Google Fonts dışında) dokunulmadan ağa. Fonts için mevcut davranış kalabilir.

- [ ] **Adım 1: Başarısız e2e** (bu dosyada `serviceWorkers: 'allow'`): `app shell works offline after first load` (yükle, SW hazır olunca `setOffline(true)`, yenile, kurulum ekranı açılır, maç oynanır), `shell list covers all js files` (Node tarafında `js/` ağacını tarayıp `SHELL` ile karşılaştıran birim testi `tests/unit/sw.test.js`).
- [ ] **Adım 2:** FAIL → **Adım 3:** Uygula → **Adım 4:** PASS.
- [ ] **Adım 5:** Commit: `Service worker: yeni dosyalar, yalnız aynı origin`.

---

### Görev 15: Supabase şeması, RLS ve RPC'ler (canlı proje)

> **🙋 Mesih'ten önce gerekenler (bu görev başlamadan Sadıc ister):** (1) Supabase'te yeni ücretsiz proje (bölge Frankfurt / eu-central-1), (2) terminalde kendisi `npx supabase login`, (3) `npx supabase link --project-ref <ref>` (DB şifresini kendisi girer), (4) Authentication → Providers → Email: "Confirm email" kapalı, (5) proje URL'si ve anon anahtarını Sadıc'a verir (ikisi de herkese açık değerler). Ajan bu adımları yapmaz, şifre ya da `service_role` anahtarı istemez.

**Dosyalar:** Oluştur `supabase/migrations/20261214000000_bust.sql`, `supabase/cleanup-test-data.sql`; Değiştir `js/config.js` (URL + anon anahtar)

**Şema ve kurallar** (tasarım §8.3-8.4, Ortak Veri Şekilleri ile birebir alan adları):
- Tablolar: `members(user_id pk → auth.users, username unique, is_admin bool default false, joined_at)`, `settings(id int pk check (id=1), invite_code text)`, `players(... ; unique index on lower(name) where deleted_at is null; unique user_id)`, `matches(id uuid pk, played_at, start_score, teams jsonb, winner_team, created_by, tournament_id, tournament_slot, updated_at, deleted_at, deleted_by)`, `turns(match_id → matches on delete cascade, seq, team, player_id, round, score, bust, finish, pk(match_id, seq))`, `tournaments(...)`, `tournament_claims(tournament_id, slot, user_id, claimed_at, pk(tournament_id, slot))`.
- Yardımcı: `is_member()`, `is_admin()` (`security definer`, `stable`).
- RLS: hepsinde açık; `select` yalnız `is_member()`; `settings` yalnız `is_admin()`; `players` update: `user_id is null or user_id = auth.uid() or is_admin()`; doğrudan insert/update/delete yerine yazmaların çoğu RPC ile.
- RPC'ler (`security definer`, `search_path = public`, üye kontrolüyle): `join_league(invite_code, username)` (yanlış kod → `invalid_invite`), `create_own_player(name, emoji, color)`, `claim_player(player_id)`, `save_match(rec jsonb)` (matches upsert + turns sil-yeniden yaz, tek işlemde; `deleted_at` null'lanır), `delete_match(id)` (turnuva maçıysa sonraki tur kontrolü, ihlalde `conflict`), `report_tournament_match(rec jsonb) -> bool` (slot kararlıysa slotsuz kaydeder ve false; final kararlanınca `status='done'`, `champion_team`), `create_tournament(t jsonb)` (aktif varsa `conflict`), `claim_slot(tid, slot)`, `admin_set_invite(code)`, `admin_merge_players(keep, drop)`, `admin_delete_player(id)`, `ping()` (anon çalıştırabilir, `select count(*) from members` yapar, veri döndürmez).
- Hata kodları istemcide `StoreError.code`'a eşlenebilsin diye `raise exception '<code>'` biçiminde (`invalid_invite`, `taken`, `conflict`, `forbidden`, `not_found`).
- `cleanup-test-data.sql`: `test_` önekli kullanıcı adlarının `auth.users`, `members` kayıtlarını; `test_` önekli oyuncuları; yalnız bu oyuncuların geçtiği maçları ve turnuvaları siler. Başında silinecek sayıları gösteren `select`'ler, tek transaction.

- [ ] **Adım 1:** Migration'ı yaz.
- [ ] **Adım 2:** `npx supabase db push` (şifre sorarsa dur, Sadıc'a bildir; Mesih kendi terminalinde çalıştırır).
- [ ] **Adım 3:** İlk davet kodu: `npx supabase db query` ya da Mesih'in SQL editöründe `insert into settings values (1, '<ajanın ürettiği rastgele test kodu>')`. Kod repoya yazılmaz; testler `BUST_TEST_INVITE` ortam değişkeninden okur.
- [ ] **Adım 4:** `js/config.js` doldur.
- [ ] **Adım 5:** Commit: `Supabase şeması, RLS, RPC`.

---

### Görev 16: SupabaseStore, şifre sıfırlama ve canlı sözleşme testleri

**Dosyalar:** Oluştur `js/store-supabase.js`, `vendor/supabase.js`, `supabase/functions/admin-reset-password/index.ts`, `tests/db/store-supabase.test.js`, `tests/db/rls.test.js`

**Arayüzler:** Store Arayüzü'nü birebir uygular; `createSupabaseStore({ url, anonKey }) -> Store`. Ağ hatası → `StoreError('offline')`. `signUp`: `auth.signUp({ email: usernameToEmail(u), password })` sonra `join_league`; `join_league` başarısızsa oturumu kapatır. Oturum supabase-js'in localStorage oturumu.
- `vendor/supabase.js`: supabase-js v2'nin ESM paketi, sürüm dosyanın ilk satırında yorum olarak.
- Edge Function: `Authorization` başlığındaki kullanıcıyı doğrular, `members.is_admin` değilse 403, `auth.admin.updateUserById(id, { password })`. `service_role` yalnız fonksiyon ortamında (`SUPABASE_SERVICE_ROLE_KEY`). Deploy: `npx supabase functions deploy admin-reset-password`.

- [ ] **Adım 1:** `tests/db/store-supabase.test.js`: `runStoreContract` canlı store ile, `prefix = 'test_' + kısa rastgele`, her test kendi kullanıcılarını açar (`skipTime: true`). Admin testleri için: önce bir `test_` kullanıcısı açılır, Mesih'e sormadan **is_admin yapılmaz**; bunun yerine admin testleri `BUST_TEST_ADMIN_USER/PASS` verilmişse koşar, verilmemişse atlanır ve raporda belirtilir.
- [ ] **Adım 2:** `tests/db/rls.test.js`: `anon cannot read any table` (tüm tablolarda boş/hata), `non member cannot read` (davetsiz `auth.signUp` yapılmış kullanıcı), `ping works for anon`.
- [ ] **Adım 3:** `BUST_TEST_INVITE=<kod> node --test tests/db/` → FAIL (store yok).
- [ ] **Adım 4:** Uygula, fonksiyonu deploy et.
- [ ] **Adım 5:** `node --test tests/db/` → PASS. `usernameToEmail` adresini Supabase reddederse dur ve Sadıc'a bildir (alternatif alan adı kararı Sadıc'ın).
- [ ] **Adım 6:** Commit: `SupabaseStore, şifre sıfırlama fonksiyonu, canlı testler`.

---

### Görev 17: Uyandırma görevi ve kurulum belgesi

**Dosyalar:** Oluştur `.github/workflows/keepalive.yml`, `.github/keepalive`; Değiştir `README.md`

- Workflow: `schedule: cron '17 6 */3 * *'` + `workflow_dispatch`. Adım 1: `curl -fsS -X POST "$SUPABASE_URL/rest/v1/rpc/ping" -H "apikey: $SUPABASE_ANON_KEY" -H "Authorization: Bearer $SUPABASE_ANON_KEY"` (secrets'tan). Adım 2: son commit 50 günden eskiyse `.github/keepalive` dosyasına tarih yazıp `github-actions[bot]` ile commit + push (`permissions: contents: write`). Gerekçe README'de: GitHub 60 gün değişiklik görmeyen herkese açık repoda zamanlanmış iş akışını kapatıyor.
- Secrets: `gh secret set SUPABASE_URL` ve `SUPABASE_ANON_KEY` (değerler config.js'tekiyle aynı, herkese açık).
- README: yeni özellikler (Türkçe kısa), kurulum bölümü (tasarım §8.8 maddeleri), ilk admin SQL'i (`update members set is_admin = true where username = '<mesih>'`), davet linki biçimi, uyku olursa ne yapılır (panelden Restore, 90 gün), yedek, testleri çalıştırma (`npm test`, `npm run e2e`, `BUST_TEST_INVITE=... node --test tests/db/`), yayın öncesi `cleanup-test-data.sql`.

- [ ] **Adım 1:** Yaz. `gh workflow run keepalive.yml` ancak push sonrası çalışır; bu görevde yalnız `actionlint` varsa onunla ya da YAML sözdizimi kontrolüyle doğrula, gerçek koşu Görev 18'de.
- [ ] **Adım 2:** Commit: `Uyandırma görevi ve kurulum belgesi`.

---

### Görev 18: Uçtan uca doğrulama ve yayına hazırlık

- [ ] **Adım 1:** `npm test`, `npm run e2e`, `node --test tests/db/` → hepsi PASS. Çıktılar Sadıc'a raporlanır.
- [ ] **Adım 2:** Canlı store ile tarayıcıda elle tur (testçi ajan, Playwright ile `?store` olmadan, `test_` kullanıcılarıyla): kayıt → misafir ekle → maç oyna → tablo → ikinci tarayıcı bağlamında aynı tabloyu gör → 3 takımlı turnuva baştan sona → çevrimdışı maç ve geri gönderim.
- [ ] **Adım 3:** 🙋 Mesih: kendi hesabını açar; Sadıc `update members set is_admin = true ...` çalıştırır (Mesih onayıyla); Mesih ekranından yeni davet kodu belirler.
- [ ] **Adım 4:** 🙋 Mesih onayıyla `cleanup-test-data.sql` çalıştırılır, sonuç sayıları raporlanır.
- [ ] **Adım 5:** 🙋 Mesih onayıyla `git push`; GitHub Pages'te açılış, `gh workflow run keepalive.yml` ile uyandırma görevinin bir kez yeşil koştuğu doğrulanır.
