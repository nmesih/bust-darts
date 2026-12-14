# Bust

A fast, phone-first dart scorer for team games like 301 and 501. No install, no account, no server: one HTML page that also works offline once opened.

<p align="center"><img src="icon-512.png" width="120" alt="Bust icon"></p>

## Rules it follows

- Pick a starting score (201, 301, 501, 701 or any custom number) and set up 2 to 4 teams.
- Teams take turns; inside a team, players rotate (A1, B1, A2, B2, ...).
- Each turn a player throws 3 darts and you enter the **turn total**.
- **Exact zero wins.** If a turn goes past the remaining score, it's a **bust**: the whole turn is void and play passes to the next team.

## Features

- Big remaining scores per team, whose turn it is, and live preview ("will bust" / "finishes!") while typing
- Each player's contribution, average, best turn and busts
- Undo (even after the game ends), rematch, remembered team and player names
- Game survives page reloads; screen stays awake during play where supported
- Installable to the home screen and works offline

## Use it on your phone

Open the GitHub Pages link of this repo, then:

- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** menu → *Add to Home screen* / *Install app*

One phone keeps the score; data is stored only in that phone's browser.

## Run locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

---

# Bust Ligi (ofis ligi sürümü)

Bust artık ofis ligi uygulaması: maçı yine telefonda, ağa beklemeden oynarsınız; sonuç ortak kayda gider.

## Yeni özellikler

- Davet koduyla kayıt, kullanıcı adı + şifre ile giriş, avatar (emoji + renk)
- Ortak oyuncu listesi ve ortak maç kaydı; çevrimdışı biten maç sırada bekler, bağlantı gelince gider
- Tablo (bu ay / tüm zamanlar), oyuncu kartı ve istatistikler
- Dengeli takım kurucu
- Eleme turnuvası (final 1 ya da 3 maç, slot sahiplenme)
- Yönetici araçları: şifre sıfırlama, davet kodu, oyuncu birleştirme/silme
- Ben sekmesinden JSON yedek indirme

## Kurulum (bir kerelik, Mesih yapar)

Supabase Free planında bir hesap en fazla 2 etkin ücretsiz proje taşır; yer yoksa eskisini duraklatın ya da silin.

1. **Proje:** supabase.com'da yeni proje aç. Proje URL'sini ve `anon` (legacy JWT) anahtarını al. İkisi herkese açıktır; `service_role` anahtarını hiçbir yere koyma.
2. **İstemci ayarı:** URL ve anon anahtarı yalnız `js/config.js` içinde durur.
3. **Şema:** `npx supabase login`, `npx supabase link --project-ref <ref>`, sonra `npx supabase db push` (`supabase/migrations/` altındaki dosyayı uygular).
4. **E-posta doğrulamayı kapat:** Dashboard, Authentication, Providers, Email: "Confirm email" kapalı olsun (kullanıcı adından sahte e-posta türetilir).
5. **Edge Function (yönetici şifre sıfırlama):** Docker gerekmez: `npx supabase functions deploy admin-reset-password --use-api`
6. **İlk davet kodu:** Ben sekmesindeki yönetici aracından ayarlanır; ilk kez SQL editöründen: `insert into settings (id, invite_code) values (1, '<kod>') on conflict (id) do update set invite_code = excluded.invite_code;` (kodu repoya yazma).
7. **İlk yönetici:** uygulamadan kayıt ol, sonra SQL editöründe:
   ```sql
   update members set is_admin = true where username = '<kullanici-adi>';
   ```
8. **Actions secret'ları** (değerler `js/config.js` ile aynı):
   ```bash
   gh secret set SUPABASE_URL
   gh secret set SUPABASE_ANON_KEY
   ```
9. **Davet linki:** `https://nmesih.github.io/bust-darts/#davet=<kod>`. Kod açılışta saklanır ve adres çubuğundan silinir.

## Uyandırma görevi (keepalive)

`.github/workflows/keepalive.yml` 3 günde bir Supabase'teki herkese açık `ping()` RPC'sini çağırır; böylece Free proje 7 günlük hareketsizlikten sonra uyumaz. İkinci adımın gerekçesi: GitHub, 60 gün değişiklik görmeyen herkese açık repoda zamanlanmış iş akışlarını kapatır. Son commit 50 günden eskiyse iş akışı `.github/keepalive` dosyasına tarih yazıp `github-actions[bot]` ile commit eder. Elle tetiklemek için: `gh workflow run keepalive.yml` (push sonrası çalışır).

Proje yine de uyursa: Supabase panelinden **Restore** et (uyuyan proje 90 gün geri alınabilir). Bu sırada uygulama çalışmaya devam eder, maçlar telefonda sırada bekler.

## Yedek

Ben sekmesinde "Yedeği indir" tüm oyuncu, maç ve turnuvaları JSON olarak verir. Düzenli aralıkla indirmek iyi olur.

## Testler

```bash
npm test      # birim testleri (node --test)
npm run e2e   # Playwright, Chromium, ?store=memory
BUST_TEST_INVITE=<kod> npm run test:db   # canlı Supabase
```

- Canlı testler için `node --test tests/db/` biçimi Node 24'te çalışmaz, `npm run test:db` kullan.
- İsteğe bağlı `BUST_TEST_ADMIN_USER` ve `BUST_TEST_ADMIN_PASS` yönetici testlerini de açar.
- Supabase kayıt sınırı (IP başına 5 dakikada yaklaşık 30) yüzünden arka arkaya canlı koşular "offline" hatasıyla düşebilir; birkaç dakika bekleyip tekrar dene.
- Canlı testler `test_` önekli kullanıcı ve oyuncu açar. Yayından önce temizle:
  `npx supabase db query --remote -f supabase/cleanup-test-data.sql` (ya da dosyayı SQL editöründe çalıştır).
