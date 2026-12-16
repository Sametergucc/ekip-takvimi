# Ekip Takvimi

Türkçe arayüzlü bir ekip takvimi. **Takvimim** kişisel ve ekip etkinliklerini Gün, İş haftası, Hafta ve Ay görünümlerinde gösterir. Gün ve hafta çizelgelerinde boş bir saate tıklayarak etkinlik ekleyebilirsin. **Bugünün yapılacakları** saatli ve tüm gün görevlerini işaretleyebileceğin bir liste sunar. **Notlarım** ekranında Genel, Fikirler, Yapılacaklar ve Toplantılar bölümlerine not ekleyebilir ve notlarını üyesi olduğun bir ekiple paylaşabilirsin. Eski takvim notlarını kişisel notlarının Genel bölümünde bulabilirsin.

Tarihi belirsiz etkinlik ve yapılacakları tahmini süreyle **Planlanacaklar** sırasına ekle. Saat önerileri seçtiğin tarihten itibaren yedi gün boyunca 09.00–18.00 aralığını tarar. **Ekibim** üzerinden ekip oluşturabilir, kodla bir ekibe katılabilir ve müsaitlik paylaşımını açabilirsin. Öneriler uygun kişi sayısını gösterir. Müsaitliğini paylaşmayan üyelerin takvimleri öneriye dahil edilmez.

## Yerel kurulum

Node.js 22, npm ve çalışan Docker Desktop gerekir. Aşağıdaki komutları proje klasöründe çalıştır.

```powershell
npm ci
npx supabase start
Copy-Item .env.example .env.local
```

`.env.local` dosyasındaki `SUPABASE_PUBLISHABLE_KEY` alanına `npx supabase status -o json` çıktısındaki `PUBLISHABLE_KEY` değerini yaz. `SUPABASE_URL`, aynı çıktıdaki `API_URL` ile eşleşmelidir. Örnek dosyanın adresleri yerel kurulum için hazırdır.

```powershell
npm run dev
```

Uygulamayı yerel takvim adresinden aç. Ad, soyad ve e-posta ile profil oluşturduğunda oturum doğrudan açılır. Çıkış yaptıktan sonra veya başka bir cihazdan giriş yapmak için **Profilim → Giriş parolası** bölümünde parola belirle. **Ekibim → Ekip oluştur** ile ekip kuran kişi yönetici olur. Ekip arkadaşların paylaşılan kodu kendi oturumlarında **Ekibim → Ekibe katıl** alanına yazabilir. [Yerel takvimi aç](http://127.0.0.1:3000)

Paylaşılan bir kurulumda uygulama için HTTPS adresi kullan. `APP_ORIGIN` değerini bu adresle, Supabase değişkenlerini de projenin URL’si ve yayınlanabilir anahtarıyla doldur. Takvime ayrılmış Supabase projesinde e-posta ve parola ile kaydı etkinleştir ve **Confirm email** ayarını kapat. Migration dosyalarını hedef projeye uygulamak için [Supabase migration akışını](https://supabase.com/docs/guides/deployment/database-migrations) izle.

## Yetkiler

| İşlem | Yetkili kullanıcı |
| --- | --- |
| Kişisel etkinliği görmek, eklemek, düzenlemek ve silmek | Etkinliğin sahibi |
| Ekip etkinliğini görmek, eklemek, düzenlemek ve silmek | O ekibin her üyesi |
| Ekip üyelerini görmek | O ekibin üyeleri |
| Ekip kodu üretmek veya üye çıkarmak | Ekip yöneticisi |
| Kodla ekibe katılmak | Güncel koda sahip, giriş yapmış kullanıcı |

Ekip oluşturucusu yönetici olur. Yönetici hesabı ekip ekranından çıkarılamaz. Çıkarılan üyenin ekip etkinliklerine erişimi sona erer ve daha önce oluşturduğu ortak etkinlikler ekipte kalır. Ortak etkinlik kaydı oluşturan ve son düzenleyen kullanıcıyı tutar.

Ekip kodu birden fazla kişi tarafından kullanılabilir. Veritabanı kodun SHA-256 özetini saklar. Kodun açık hali kod üretilirken bir kez döner. Yönetici yeni kod oluşturduğunda veya bir üyeyi çıkardığında eski kod geçersiz olur. Yeni kod oluşturmak mevcut üyelikleri etkilemez. Kişisel takvim ve oturum her kullanıcıya kendi hesabı üzerinden bağlanır.

## API sözleşmesi

Tüm uygulama işlemleri aynı origin üzerinden çalışır. Giriş, Supabase oturumunu HTTP-only çerezlerle kurar. Tarayıcı istemcisinde göreli `/api/…` adresleri kullanılabilir. JSON isteklerinde `Content-Type: application/json` gönder. Başarılı JSON yanıtları `{ "data": … }`, hatalar `{ "error": { "code": "…", "message": "…" } }` biçimindedir. Doğrulama hatalarında `error.fields` alanı alan yolu ve mesaj içerebilir. `204` yanıtlarının gövdesi boştur.

| Yöntem ve yol | İstek / sonuç |
| --- | --- |
| `POST /api/auth/sign-up` | `{first_name,last_name,email}` → 201, `{authenticated:true}` ve oturum çerezi. `{email,password}` kullanan istemciler de desteklenir |
| `POST /api/auth/sign-in` | `{email,password}` → 200, `{authenticated:true}` |
| `POST /api/auth/sign-out` | 204 |
| `GET /api/me` | `{user_id,email,first_name,last_name,time_zone,needs_password}` |
| `PATCH /api/me` | `{first_name,last_name}` veya `{time_zone:"Europe/Istanbul"}` → güncel profil |
| `PUT /api/me` | `{password}` → 204, giriş parolası kaydedilir |
| `GET /api/teams` | Kullanıcının ekipleri. Her ekipte `id`, `name`, `created_at`, `role` |
| `POST /api/teams` | `{name:"Tasarım"}` → 201, ekip ve paylaşıma hazır `code` |
| `GET /api/teams/{teamId}/members` | `[{user_id,email,role}]` |
| `DELETE /api/teams/{teamId}/members/{userId}` | 204 |
| `POST /api/teams/{teamId}/code` | 201, yeni `{code}` |
| `PATCH /api/teams/{teamId}/availability` | `{share}` → kullanıcının bu ekip için müsaitlik tercihi |
| `POST /api/teams/join` | `{code}` → `{team_id}`. Kodlar büyük/küçük harf duyarsızdır ve tireyle yazılabilir |
| `GET /api/events?from=2026-12-01&to=2027-01-01&view=all` | Aralıkla kesişen görünür kayıtlar. Liste yanıtı ekip adı için `team_name` ekler |
| `POST /api/events` | Etkinlik alanları ve isteğe bağlı `team_id` → 201, etkinlik |
| `GET /api/events/queue` | Erişilebilir tarihsiz planlar |
| `GET /api/events/{eventId}` | Tek etkinlik |
| `GET /api/events/{eventId}/availability?from=2026-12-15&time_zone=Europe/Istanbul` | Tarihsiz kayıt için `{total,checked,slots}` |
| `PUT /api/events/{eventId}` | Güncel `version` ve düzenlenebilir etkinlik alanları → güncellenen etkinlik |
| `PATCH /api/events/{eventId}` | `{version,completed}` → yapılacağın güncel durumu |
| `DELETE /api/events/{eventId}` | `{version}` → 204 |

### Tarihler ve örnek istekler

Listelemede `from` dahil, `to` hariç yerel takvim tarihleridir. Aralık 1–93 gün olabilir. `view` için `all` (varsayılan), `personal` veya `team` kullan. Belirli ekip için `view=team&team_id={teamId}` gönder. İsteğe bağlı `time_zone` saatli kayıtların aralık sınırlarını belirler, varsayılanı profilin saat dilimidir.

Aşağıdaki `POST /api/events` isteği kişisel ve saatli bir etkinlik oluşturur.

```json
{
  "title": "Haftalık planlama",
  "description": "Öncelikleri gözden geçir",
  "location": null,
  "all_day": false,
  "starts_at": "2026-12-14T09:00:00+03:00",
  "ends_at": "2026-12-14T10:00:00+03:00"
}
```

Ekip etkinliği oluşturmak için isteğe `team_id` ekle. Saatli kayıtlarda UTC veya açık UTC farkı içeren ISO 8601 zaman damgaları kullan. PostgreSQL bu zamanları saat diliminden bağımsız anlar olarak saklar. Aynı günün tüm gün kaydı için `all_day: true`, `start_date: "2026-12-14"` ve `end_date: "2026-12-15"` gönder. Tüm gün bitişi de hariçtir. Arayüzdeki **Son gün** alanı dahildir ve API’ye gönderilirken bir gün eklenir.

Yapılacak oluşturmak için `is_task: true` gönder. Tarihsiz kayıtlar `all_day: false` ve `planning_minutes` alır. Takvime yerleştirmek için `PUT` isteğinde başlangıç ve bitişi gönder. Tamamlanma durumu `completed_at` alanında görünür.

Kayıt yanıtında `id`, `owner_id`, `team_id`, `created_by`, `updated_by`, `created_at`, `updated_at`, `version` ve etkinlik alanları bulunur. Kullanılmayan tarih/saat çifti `null` döner. Kapsam, sahip ve ekip oluşturma sırasında belirlenir. Güncellemede etkinlik alanlarını ve eldeki `version` değerini gönder. Kayıt sürümü eşleşmezse son kaydı al ve değişiklikleri yeniden uygula.

```json
{
  "error": {
    "code": "event_version_conflict",
    "message": "Etkinlik değişti. Güncel kaydı yeniden yükle."
  }
}
```

| HTTP | Durum |
| --- | --- |
| 400 | Geçersiz alan, tarih aralığı veya ekip kodu biçimi |
| 401 | Oturum gerekli veya giriş bilgileri geçersiz |
| 403 | İşlem için izin yok |
| 404 | Kayıt bulunamadı veya oturumdaki kullanıcıya görünmüyor |
| 409 | Etkinlik sürümü eski veya ekip işlemi mevcut durumla çakışıyor |
| 429 | Kimlik doğrulama istek sınırı |

## Kaynak kodu ve testler

`supabase/migrations/` şemayı, RLS politikalarını ve kontrollü yazma işlemlerini içerir. Okumalar kullanıcı bağlamında RLS ile sınırlandırılır. Ekip ve etkinlik yazma işlemleri erişim denetimi yapan veritabanı fonksiyonları üzerinden yürür. `src/app/api/` HTTP uçlarını, `src/lib/client/api.ts` tarayıcı istemcisini, `src/components/` sade arayüzü içerir.

Supabase çalışırken aşağıdaki komutları kullan.

```powershell
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

Playwright gerektiğinde Next.js’i başlatır. Testler yerel Auth ve PostgreSQL üzerinde kayıt sonrası doğrudan giriş, kodla üyelik, eski kodun iptali, paylaşılan etkinliklerin düzenlenmesi, kişisel gizlilik, tarih sınırları ve temel tarayıcı akışlarını sınar.

## Katkıda bulunanlar

- Uğur Coşkun ([@ugurrcoskun](https://github.com/ugurrcoskun))
