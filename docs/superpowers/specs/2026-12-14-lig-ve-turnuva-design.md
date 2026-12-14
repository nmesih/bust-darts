# Bust: ofis ligi, istatistik, takım kurucu, avatar ve turnuva

Tarih: 2026-12-14 · Karar veren: Mesih · Tasarım: Sadıc (Opus)

## 1. Amaç ve neden

Bust bugün tek maçlık, tek telefonda çalışan bir skor tutucu (`index.html`, sunucusuz, GitHub Pages'te, PWA). Mesih ve ofisteki çekirdek ekip (15-20 kişi) genelde haftada 2 gün öğle arasında (düzenli değil, 2 hafta oynanmadığı da olur) 2v2 / 3v3 oynuyor, takımlar her seferinde değişiyor. İstek ofisteki arkadaşı Berk'ten geldi.

Hedef: Bust **ofisin ortak dart ligine** dönüşsün.
- Skoru kim tutarsa tutsun (değişen telefonlar), sonuçlar ortak bir yerde birikir.
- Herkes kendi telefonundan oyuncu tablosunu, kendi kartını görür.
- Arada turnuva düzenlenir (Mesih için ofiste görünürlük).
- Uzun vadede "fenomen" olursa daha geniş kitleye açılması ayrıca konuşulacak.

Başarı: Ofiste ilk hafta herkes hesabını açmış, en az birkaç maç ortak tabloya düşmüş, bir turnuva baştan sona uygulamadan yönetilmiş.

## 2. Hedefler, hedef dışı, anti-hedefler

**Bu turda yapılacak (1. sürüm + turnuva):**
1. Ortak kayıt (Supabase) ve kullanıcı adı + şifre ile hesap
2. Kayıtlı oyuncu listesi, misafir oyuncu, avatar
3. İstatistik tablosu ve oyuncu kartı
4. İsteğe bağlı takım kurucu (rastgele / dengeli)
5. Turnuva modu (tek maç eleme)
6. Güvenlik ağı: çevrimdışı sıra, uyandırma görevi, yedek indirme

**Bu turda yok (2. sürüm):** Haftanın oyuncusu (düzensiz oyun yüzünden 2. sürümde "son oyun gününün oyuncusu" gibi yeniden düşünülecek), en uyumlu ikili, birebir rekabet karnesi. Veri modeli bunları sonradan hesaplayabilecek şekilde her turu saklar.

**Hiç yok:** Maç süresi / başlayan takım istatistiği ekranda gösterilmez (veri zaten tur sırasından çıkarılabilir). Gruplu turnuva. Fotoğraf avatar. E-posta ile hesap / e-postayla şifre sıfırlama. Hile koruması (ekip birbirine güveniyor). Ücretli plan.

**Anti-hedefler (çalışsa bile başarısızlık sayılır):**
- Maç oynamak internete ya da Supabase'in ayakta olmasına bağlı hale gelirse.
- Bugünkü hızlı skor girişi (tuş takımı, bust önizlemesi, geri al) yavaşlar ya da karmaşıklaşırsa.
- Kurulum her öğle arası bugünkünden daha uzun sürerse.
- Herhangi bir aylık ücret doğarsa.

## 3. Kısıtlar

- **Tamamen ücretsiz.** Supabase Free + GitHub Pages + GitHub Actions (repo herkese açık).
- Ön yüz GitHub Pages'te statik kalır. **Derleme adımı yok** (bundler, framework yok); bugünkü gibi düz HTML/CSS/JS. Dosya sayısı artabilir (ES module).
- Repo herkese açık: **gizli anahtar, davet kodu, şifre repoda olmaz.** Supabase URL ve `anon` anahtarı herkese açık olabilir (tasarımı gereği), güvenlik RLS ile sağlanır. `service_role` anahtarı asla istemciye ya da repoya girmez.
- Arayüz Türkçe, telefon öncelikli, bugünkü görsel dil (koyu tema, takım renkleri, `board()` SVG) korunur.
- Yazıda em dash (—) kullanılmaz (Mesih kuralı).
- Repo `nmesih/bust-darts`, site `https://nmesih.github.io/bust-darts/` (yerel klasör adı `bust`). Tüm yollar göreli kalmalı (service worker kapsamı, manifest, davet linki).
- Bu Mac'te Docker yok, yani yerel Supabase çalıştırılamaz. Node 24 ve Playwright tarayıcıları kurulu.

## 4. Yaklaşımlar

**Ortak kayıt için değerlendirilenler:**
| Yol | Artı | Eksi |
|---|---|---|
| **Supabase (seçildi)** | Ücretsiz Postgres, sunucu kodu yok, hazır auth, Mesih TripCanvas'tan tanıyor, ilişkisel veri istatistik için rahat | Free planda 7 gün hareketsizlikte proje uyur |
| Firebase | Çevrimdışı ve anlık güncelleme hazır | Yeni araç, doküman modeli ilişkili istatistikte zahmetli |
| Cloudflare Workers + D1 | Uyku yok, tam kontrol | Yazılacak ve bakılacak kod ikiye katlanır |
| Google Sheets / WhatsApp ile dosya | | Yavaş-kırılgan / herkes kendi telefonundan göremez |

**Kimlik için:** Önce şifresiz "ben buyum" önerildi; Berk'in itirazıyla **Supabase Auth, kullanıcı adı + şifre** seçildi. Kendi PIN sistemimiz (şifre saklama ve oturumu kendimiz yazmak, 4 hane kırılabilir) elendi.

**Avatar için:** **Emoji + renkli daire** seçildi. Fotoğraf (depolama, uygunsuz içerik, mahremiyet) ve hazır çizgi avatar kütüphanesi (bağımlılık) elendi.

**Turnuva için:** **Tek maç eleme** seçildi, gruplu format elendi (öğle arası kısa, karmaşık).

## 5. Mesih'in verdiği kararlar (değiştirilmez)

1. Değişen telefonlar skor tutabilir; sonuçlar ortak yerde (Supabase) toplanır; herkes tabloyu kendi telefonundan görür.
2. Tamamen ücretsiz. Uyku riskine karşı: GitHub Actions ile uyandırma + çevrimdışı sıra + yedek indirme.
3. Her tur ayrı ayrı saklanır (oyuncu, tur no, skor, bust, bitiriş) + maç tarihi. Süre ve başlayan takım istatistiği yok.
4. Hesap: **kullanıcı adı + şifre, e-posta yok.** Kayıt için davet kodu. **Şifre sıfırlama Mesih'te (yönetici).**
5. Hesabı olmayanlar **misafir oyuncu** olarak oynayabilir; sonradan hesap açan "bu benim" deyip geçmişini sahiplenir.
6. Takım kurucu **isteğe bağlı**: elle kurulum aynen kalır; istenirse rastgele ya da dengeli kurulur.
7. İstatistikler: maç, galibiyet, galibiyet %, toplam tur (atış), toplam skor, tur ortalaması, en yüksek tur, bitirici atış, bust, 100+ ve 140+ tur sayısı, form (son 5). Filtre: bu ay / tüm zamanlar. **Haftalık filtre yok** (Mesih, 2026-12-14: oyun düzenli değil, bazen 2 hafta oynanmıyor).
8. **Avatar:** emoji + renk. Yeni oyuncuyu ekleyen avatarını seçer; hesabı olan oyuncu kendi avatarını değiştirir; hesabı olanınkini başkası değiştiremez; misafirinkini herkes değiştirebilir.
9. Turnuva: takımlar turnuva boyunca sabit, kura ile eşleşme ağacı, bay geçme kurayla, eşleşmeler tek maç, finalde isteğe bağlı "3'te 2", ortak kayıtta tutulur (birden çok öğle arasına yayılır, sıradaki maçı herhangi bir telefon başlatır), turnuva maçları lig tablosuna sayılır, şampiyon ekranı + şampiyonlar listesi, giriş yapmış herkes turnuva açabilir.
10. Hile koruması yok; oyuncu ekleme, isim düzeltme, yanlış maçı silme giriş yapmış herkese açık.

## 6. Kullanıcının göreceği uygulama

### 6.1 İlk açılış ve hesap
- Davet linki: `https://nmesih.github.io/bust-darts/#davet=<KOD>`. Kod URL'nin **hash** kısmında (sunucuya gitmez), telefonda saklanır, adres çubuğundan silinir.
- Giriş yapılmamışsa: **Giriş / Kayıt** ekranı. Kayıt: kullanıcı adı + şifre (+ davet kodu linkten geldiyse otomatik dolu, gelmediyse elle girilir).
- **Kullanıcı adı ile oyuncu adı ayrıdır (Sadıc kararı).** Kullanıcı adı yalnız giriş içindir, değişmez. Ekranlarda görünen **oyuncu adı**dır: varsayılanı kullanıcı adı, sahibi istediği zaman değiştirebilir (benzersizlik kuralı geçerli). Kayıtta kullanıcı adı alınmışsa "bu kullanıcı adı alınmış" denir. Sahiplenmeyi reddeden kişinin varsayılan oyuncu adı bir misafirinkiyle çakışırsa başka bir oyuncu adı girmesi istenir.
- Kayıttan hemen sonra: **"Listede zaten var mısın?"** Misafir oyuncular listelenir; biri seçilirse o misafir bu hesaba bağlanır (geçmişi onun olur). Seçilmezse yeni oyuncu oluşur. Ardından avatar seçimi (misafirden geldiyse mevcut avatar ön seçili).
- Oturum telefonda kalır; bir kere giriş yapınca bir daha sorulmaz, internetsiz de açılır.
- Uygulama ana ekrandan (standalone) açılmadıysa bir kere **"Ana ekrana ekle"** ipucu gösterilir (iPhone'da Safari ile ana ekran uygulamasının hafızası ayrı, Safari kayıtlı veriyi silebilir; gönderilmeyi bekleyen maçlar da bu hafızada).

### 6.2 Ana ekran (giriş yapmışken)
Alt sekme ya da üst gezinme ile dört bölüm:
- **Oyna:** bugünkü kurulum ekranı, oyuncular artık listeden seçilir.
- **Tablo:** lig tablosu.
- **Turnuva:** aktif turnuva / yeni turnuva / şampiyonlar.
- **Ben:** kendi kartım, avatarım, ayarlar (yedeği indir, çıkış, yöneticiyse yönetici araçları).

Üstte durum çizgisi: çevrimdışıysa "Çevrimdışı", gönderilmeyi bekleyen maç varsa "**N maç gönderilmeyi bekliyor**", Supabase'e ulaşılamıyorsa tablo üstünde "Son güncelleme: <zaman>, güncel değil".

### 6.3 Oyna (maç kurulumu)
- Başlangıç sayısı seçimi aynen kalır (201/301/501/701/başka).
- Takımlar: 2-4 takım, her takımda 1-4 oyuncu (bugünkü sınırlar). Oyuncu kutusu artık **oyuncu seçici**: dokununca avatar + isim listesi (arama kutusuyla), o maçta zaten seçili olanlar gri. Listede yoksa **"+ Yeni oyuncu"**: isim + avatar seçilir, misafir olarak eklenir.
- **Takım kurucu (isteğe bağlı) düğmesi:** "Bugün kim var?" listesinden oyuncular işaretlenir, takım sayısı seçilir, **Rastgele** ya da **Dengeli** denir. Sonuç kurulum ekranına yerleşir, elle değiştirilebilir, "Yeniden karıştır" düğmesi vardır.
- Atış sırası metni ve "başlat" aynen kalır. Takım adları elle verilebilir; boşsa takım oyuncularının adlarından üretilir ("Ali & Berk").

### 6.4 Maç ekranı
Bugünkü ekran aynen kalır (tuş takımı, bust önizlemesi, "Iska · 0", "Tam X ile bitir", geri al, menü). Tek ekleme: oyuncu adlarının yanında küçük avatar. **Maç hiçbir noktada ağa beklemez.**

### 6.5 Maç sonu
- Bugünkü sonuç ekranı + avatarlar.
- Maç bitince sonuç **otomatik gönderilir**; ekranda "Kaydedildi ✓" / "Gönderilmeyi bekliyor" durumu.
- "Son turu geri al" aynen çalışır. Gönderilmiş maç geri alınırsa sunucudaki kayıt kaldırılır; maç yeniden bittiğinde aynı kimlikle tekrar yazılır.
- "Rövanş" ve "Takımları değiştir" aynen.

### 6.6 Tablo
- Filtre: **Bu ay / Tüm zamanlar** (ay, saat dilimi Europe/Istanbul). Haftalık filtre yok.
- Satır: sıra, avatar, isim, maç, galibiyet, **galibiyet %**, ortalama, en yüksek tur, form (son 5, ✅/❌ ya da renkli nokta).
- Sıralama: galibiyet %; **en az 3 maç** oynamayanlar sıralamanın altında ayrı "Az maç oynayanlar" bölümünde. Eşitlikte ortalama.
- Sütun başlığına dokununca o sütuna göre sıralanabilir (ortalama, en yüksek tur vb.).
- Satıra dokununca **oyuncu kartı**.

### 6.7 Oyuncu kartı (ve "Ben")
Avatar, isim, seçili dönem için: maç, galibiyet, galibiyet %, toplam tur, toplam skor, ortalama, en yüksek tur, bitirici atış, bust, 100+, 140+, form, son maçları listesi. Kendi kartında avatar değiştirme. Turnuva şampiyonlukları rozet olarak (🏆 x2).

### 6.8 Turnuva
- **Yeni turnuva:** ad, başlangıç sayısı, takımlar (elle ya da takım kurucu; her takım 1-4 oyuncu, en az 3 takım), final formatı (tek maç / 3'te 2). **Kura çek** → eşleşme ağacı.
- Takım sayısı 2'nin kuvveti değilse ilk turda kurayla seçilen takımlar bay geçer (ağaç bir sonraki 2'nin kuvvetine tamamlanır).
- **Ağaç ekranı:** turlar sütun sütun (dar ekranda yatay kaydırma ya da tur tur liste), her eşleşme kartında takımlar, avatarlar, skor/sonuç. Oynanabilir eşleşmede **"Başlat"**.
- "Başlat" normal maç ekranını açar (2 takım, turnuvanın başlangıç sayısı). Maç bitince sonuç turnuvaya işlenir, kazanan bir üst tura geçer. Final "3'te 2" ise seri durumu (1-0, 1-1) gösterilir; her ayak ayrı maç olarak kaydedilir.
- Bir eşleşme bir telefonda başlatılınca diğer telefonlarda "**<isim> oynatıyor**" görünür. Yine de başlatmak isteyene uyarı + "Yine de başlat" verilir (son biten geçerli olur).
- Yanlış girilmiş bir turnuva maçı silinebilir; o eşleşme ve ondan sonra ilerleyen kısım geri açılır (sonraki turda o kazananla oynanmış maç varsa önce o silinmeli, uyarı ile).
- Final bitince **şampiyon ekranı** (konfeti/kutlama, takım ve avatarlar). Turnuva "Şampiyonlar" listesine girer.
- Turnuva iptal edilebilir (oynanmış maçlar ligde kalır).
- Aynı anda en çok bir aktif turnuva olur.

### 6.9 Yönetici (yalnız Mesih)
"Ben" ekranında yalnız yöneticiye görünen bölüm: **kullanıcının şifresini sıfırla** (yeni geçici şifre belirler, Mesih kişiye iletir), **davet kodunu değiştir**, **iki oyuncuyu birleştir** (yanlışlıkla aynı kişi için iki misafir açılırsa), oyuncu sil (maçı olmayan).

### 6.10 Yedek
"Ben" → **Yedeği indir**: tüm oyuncular, maçlar, turlar, turnuvalar tek JSON dosyası olarak indirilir.

## 7. Kurallar (davranış ayrıntıları)

- **Kazanan:** tam sıfıra indiren takım. Galibiyet o maçta kazanan takımdaki **her oyuncuya** yazılır. Maç: o maçta oynayan her oyuncuya.
- **Toplam tur (atış):** oyuncunun girdiği tur sayısı (bust turları dahil).
- **Toplam skor:** bust olmayan turların toplamı (bugünkü `total` gibi).
- **Ortalama:** toplam skor / toplam tur (bust turu 0 sayılır gibi davranır; bugünkü maç sonu ekranıyla tutarlı).
- **En yüksek tur:** bust olmayan en yüksek tur skoru.
- **100+ / 140+:** bust olmayan, skoru ≥100 / ≥140 olan tur sayısı (140+ olanlar 100+'a da sayılır).
- **Bitirici atış:** takımını tam sıfıra indiren tur.
- **Form:** oyuncunun en son 5 maçının sonucu, yeniden eskiye.
- **Galibiyet %:** galibiyet / maç. Sıralamaya giriş eşiği 3 maç (seçili dönem içinde).
- **Dengeli takım kurucu:** oyuncu gücü = tüm zamanlar tur ortalaması; 5 turdan az verisi olan oyuncu, verisi olanların medyanı sayılır (kimsenin verisi yoksa hepsi eşit). Amaç takım toplam güçleri arasındaki farkı en aza indirmek; 20 kişide tüm dağılımları denemek gerekmez, iyi bir sezgisel yöntem (sıralayıp yılan dağıtımı + iyileştirme takası) yeter. Takım boyları en fazla 1 farklı olur. Aynı güçte seçeneklerde rastgelelik olsun ki "Yeniden karıştır" farklı sonuç versin.
- **Silinmiş maç** hiçbir istatistikte sayılmaz.
- Misafir sahiplenilince oyuncu kimliği aynı kalır, sadece hesaba bağlanır; geçmiş maçlar yeniden yazılmaz.

## 8. Teknik tasarım

### 8.1 Dosya düzeni (derleme yok, ES module)
Önerilen (builder değiştirebilir, ilke: **saf mantık DOM'dan ve ağdan ayrı, Node ile test edilebilir**):
```
index.html            # kabuk, CSS, <script type="module" src="js/app.js">
js/app.js             # ekranlar, olaylar, yönlendirme
js/game.js            # maç motoru: submit/undo/bust/kazanan (bugünkü mantık, saf)
js/stats.js           # istatistik hesapları (saf)
js/teams.js           # takım kurucu (saf)
js/bracket.js         # turnuva ağacı, kura, bay, ilerleme (saf)
js/store.js           # veri katmanı arayüzü + MemoryStore
js/supa.js            # SupabaseStore (supabase-js)
js/queue.js           # çevrimdışı gönderim sırası (saf mantık + localStorage adaptörü)
js/avatars.js         # emoji ve renk listesi
vendor/supabase.js    # supabase-js ESM paketinin sabit sürümlü kopyası (CDN'e bağımlı olmasın, offline cache'e girsin)
supabase/migrations/  # şema, RLS, RPC (SQL)
supabase/functions/   # admin-reset-password (Edge Function)
.github/workflows/keepalive.yml
tests/                # node --test birim testleri + Playwright e2e
```

### 8.2 Veri katmanı
- `store` arayüzü: oturum (signUp, signIn, signOut, currentUser), oyuncular (list, create, update avatar/isim, claim), maçlar (list, upsert, delete), turnuvalar (get active, create, update, list champions), yönetici işlemleri, yedek.
- İki uygulama: **SupabaseStore** (gerçek) ve **MemoryStore** (test ve geliştirme). Uygulama `?store=memory` ile MemoryStore'la açılabilir; e2e testler böyle koşar.
- Okumalar önce telefondaki önbellekten (localStorage) gelir, arkadan Supabase'ten tazelenir. 20 kişi, yılda birkaç yüz maç: **tüm maçlar ve turlar istemciye çekilir, istatistik istemcide hesaplanır.** Tazeleme artımlı olabilir (`updated_at > son`), ama ilk sürümde hepsini çekmek de kabul (builder kararı, boyut ölçülsün).

### 8.3 Şema (öneri, builder ince ayar yapabilir)
- `profiles` / `players`: `id uuid pk`, `name text` (büyük-küçük harf duyarsız benzersiz), `emoji text`, `color text`, `user_id uuid null unique` (hesaba bağlıysa), `created_by uuid`, `created_at`, `deleted_at null`.
- `members`: `user_id pk`, `username`, `is_admin bool`, `joined_at`. Lige katılmış (davet kodunu doğrulamış) kullanıcılar.
- `settings`: tek satır, `invite_code` (yalnız admin okur/yazar).
- `matches`: `id uuid pk` (**istemcide üretilir**, gönderim tekrar edilebilir/idempotent olsun), `played_at timestamptz`, `start_score int`, `teams jsonb` (takım adları, oyuncu id'leri, sıralı), `winner_team int`, `created_by uuid`, `tournament_id null`, `tournament_slot null`, `updated_at`, `deleted_at null`, `deleted_by null`.
- `turns`: `match_id`, `seq int`, `team int`, `player_id uuid`, `round int`, `score int`, `bust bool`, `finish bool`; pk (`match_id`,`seq`). (Ya da `matches.turns jsonb`; istatistik istemcide hesaplandığı için ikisi de olur. İlişkisel tablo 2. sürüm sorguları için tercih edilir.)
- `tournaments`: `id`, `name`, `start_score`, `final_best_of (1|3)`, `teams jsonb`, `draw jsonb` (kura sonucu: ilk tur yerleşimi ve bay'lar; kuradan sonra **değişmez**), `status (active|done|cancelled)`, `champion_team`, `created_by`, `created_at`, `updated_at`.
- **Turnuva durumunun kaynağı sunucudur (Sadıc kararı).** Ağacın ilerlemesi ayrı bir jsonb olarak istemcilerce yeniden yazılmaz; `draw` + o turnuvanın silinmemiş maçlarından (`matches.tournament_id`, `tournament_slot`) **türetilir**. Aynı türetme `bracket.js` içinde saf fonksiyon olarak istemcide de vardır (çevrimdışı gösterim için). Bir eşleşmeye sonuç yazma, maç silme (sonraki turda oynanmış maç varsa reddeder), şampiyonu ve `status`'u güncelleme `security definer` RPC'lerle yapılır (ör. `report_tournament_match`, `delete_match`). İki telefon aynı slotu bitirirse sunucu ilk geleni slota yazar, ikincisini slotsuz lig maçı olarak kaydeder ve istemciye bildirir.
- "Oynatıyor" bilgisi ayrı küçük tablo: `tournament_claims(tournament_id, slot, user_id, claimed_at)`; 30 dakikadan eski kayıt geçersiz sayılır.
- Maç upsert'i ve turları **tek RPC ile atomik** yazılsın (`save_match(match jsonb, turns jsonb)`), yarım kayıt olmasın.

### 8.4 Güvenlik (RLS)
- Tüm tablolarda RLS açık. **Yalnız `members` tablosunda satırı olan kimliği doğrulanmış kullanıcı** okur/yazar. Giriş yapmamış (`anon`) hiçbir şey okuyamaz.
- **Kayıt ve davet kodu:** Supabase Auth'ta kayıt teknik olarak açık kalır (anon anahtar herkese açık); yabancı biri hesap açsa bile `members` satırı olmadığı için hiçbir şey göremez. `members` satırı yalnız `join_league(invite_code, username)` adlı `security definer` RPC ile oluşur, kod yanlışsa reddeder.
- **Kullanıcı adı → e-posta:** Supabase Auth e-posta ister. Kullanıcı adından belirlenimli, gerçek olmayan bir adres üretilir (ör. küçük harfe çevrilmiş kullanıcı adının güvenli kodlaması + sahip olunmayan, e-posta almayacak bir alan adı). **E-posta doğrulaması kapalı.** Türkçe karakterli kullanıcı adları çalışmalı. Kullanıcı adı büyük-küçük harf duyarsız benzersiz.
- Oyuncu avatar/isim güncelleme: `user_id` doluysa yalnız o kullanıcı (ya da admin); misafirse her üye.
- Misafir sahiplenme: `claim_player(player_id)` RPC; oyuncu misafir değilse ya da kullanıcının zaten oyuncusu varsa reddeder.
- Silme: üyeler maç ve turnuva maçlarını yumuşak siler (`deleted_at`). Oyuncu silme/birleştirme yalnız admin.
- **Şifre sıfırlama:** `admin-reset-password` Edge Function; çağıranın `members.is_admin` olduğunu doğrular, Auth Admin API ile şifreyi değiştirir. `service_role` anahtarı yalnız Edge Function ortamında.
- İlk admin: Mesih'in hesabı açıldıktan sonra SQL ile `is_admin=true` yapılır (kurulum adımı, belgelenir).

### 8.5 Çevrimdışı ve gönderim sırası
- Maç bitince `matches` kaydı sıraya (localStorage) girer, hemen gönderilmeye çalışılır. Başarısızsa: uygulama açılışında, `online` olayında, görünür olunca ve her N saniyede tekrar. Gönderim idempotent (istemci uuid'si).
- Çevrimdışı eklenen yeni oyuncu da sıraya girer (istemci uuid'si). Gönderimde aynı isimde (harf duyarsız) bir oyuncu zaten varsa yeni oyuncu oluşturulmaz, sıradaki maçlardaki id o oyuncuya çevrilir.
- Turnuva maç sonucu çevrimdışıyken de yerel ağaçta ilerler, gönderilince sunucu ağacına işlenir. Çakışma (iki telefon aynı eşleşmeyi bitirdi): son biten geçerli, diğeri normal lig maçı olarak kalır ve kullanıcıya bildirilir.
- **Service worker:** bugünkü `sw.js` tüm GET isteklerini önbelleğe alıyor; **Supabase isteklerini önbelleğe almamalı** (yalnız aynı origin). Yeni dosyalar (js/, vendor/) uygulama kabuğuna eklenir, `CACHE` sürümü artırılır.

### 8.6 Mevcut veriden geçiş
Telefonda `dart.cfg` (son takım/oyuncu adları) ve yarım kalmış `dart.game` olabilir. Yarım maç yeni sürümde açılabilmeli ya da kullanıcıya "eski maç: bitir/at" seçeneği sunulmalı; eski isimler oyuncu seçicide öneri olabilir. Eski yerel maçlar lige aktarılmaz.

### 8.7 Uyandırma (keepalive)
- `.github/workflows/keepalive.yml`: **3 günde bir** (cron) çalışır, Supabase'e anon anahtarla herkese açık, veri döndürmeyen bir `ping()` RPC çağırır (veritabanı etkinliği sayılması için gerçekten bir sorgu yapsın).
- GitHub 60 gün değişiklik olmayan herkese açık repoda zamanlanmış iş akışlarını kapatır; iş akışı bunu önleyecek bir önlem içerir (ör. aylık, zararsız bir otomatik commit ya da iş akışını API ile yeniden etkinleştirme). Builder seçer, gerekçesini README'ye yazar.
- Supabase URL ve anon anahtarı Actions secret olarak tutulur.
- Proje yine de uyursa: Mesih panelden "Restore" eder (90 gün süresi var); uygulama bu sırada çalışmaya devam eder (6.2 uyarıları).

### 8.8 Ayarlar ve kurulum belgesi
`README.md`'ye kurulum bölümü: Supabase projesi açma (Mesih yapar), migration'ları uygulama, Auth'ta e-posta doğrulamayı kapatma, Edge Function'ı yükleme, ilk davet kodunu ve admin'i ayarlama, Actions secret'ları, davet linki biçimi. İstemcideki Supabase URL + anon anahtarı tek bir `js/config.js` dosyasında.

## 9. Test stratejisi

- **Birim (node --test, bağımlılık yok):** `game.js` (bust, bitiş, geri al, tur sayacı, oyuncu rotasyonu; bugünkü davranışla birebir), `stats.js` (her istatistik ve dönem filtresi, eşik, silinmiş maç), `teams.js` (denge, boyut, rastgelelik, verisiz oyuncu), `bracket.js` (2-16 takım, bay'lar, ilerleme, 3'te 2 seri, silme sonrası geri açılma), `queue.js` (tekrar deneme, idempotentlik, çevrimdışı oyuncu birleştirme).
- **E2E (Playwright, MemoryStore ile):** kayıt → misafir sahiplenme → avatar; maç kur (seçici + yeni oyuncu) → oyna → bitir → tablo güncel; takım kurucu; turnuva 5 takım baştan sona; çevrimdışı gönderim sırası; telefon boyutu (375x812) ve kısa ekran.
- **Supabase (gerçek, test projesi):** RLS'nin anon'a kapalı olduğu, üye olmayanın hiçbir şey okuyamadığı, yanlış davet koduyla katılamadığı, başkasının hesaplı oyuncusunun avatarını değiştiremediği, admin olmayanın şifre sıfırlayamadığı; `save_match` atomikliği. **Karar (Mesih): tek proje, canlı projede test.** Ofise davet linki gitmeden önce testler canlı projede `test_` önekli kullanıcılar ve oyuncularla koşar; yayın öncesi bir temizlik betiği (`supabase/cleanup-test-data.sql`) test kullanıcılarını, oyuncularını, maçlarını ve turnuvalarını siler. Yayından sonra veritabanı testleri yalnız `test_` önekli verilerle ve her koşunun sonunda kendi verisini silerek çalışır; canlı veriye dokunan test yazılmaz.
- **Kurulum erişimi:** Projeyi Mesih açar ve terminalde kendisi `npx supabase login` yapar (anahtar ajanların eline geçmez). Migration'lar ve Edge Function bundan sonra `npx supabase` CLI ile uygulanır. Supabase'e dokunan işler planın sonuna toplanır; öncesindeki her şey MemoryStore ile geliştirilip test edilir.
- Testçi ajan her görevi bağımsız doğrular; mevcut davranışın (skor girişi, bust, geri al, sayfa yenileyince devam) bozulmadığı her zaman kontrol edilir.

## 10. Builder'a bırakılanlar

Dosya bölünmesinin ayrıntısı, CSS ve görsel yerleşim (mevcut dil korunarak), emoji/renk listesinin tam içeriği (yaklaşık 40 emoji, 8 renk, okunaklı), dengeli kurucu algoritmasının ayrıntısı, ağaç ekranının dar ekrandaki çizimi, artımlı tazeleme, keepalive'ın 60 gün önlemi, kullanıcı adı → e-posta kodlaması.
