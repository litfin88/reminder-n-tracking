# Track&Tie push sunucusu

Uygulama kapalıyken su, görev ve ezan bildirimlerinin gelmesini sağlar. iPhone'da kapalı bir PWA'ya bildirim göndermenin tek yolu Web Push olduğu için bu sunucu gerekli.

- Cloudflare Workers + D1 kullanır. Arkadaş grubu ölçeğinde **ücretsiz katmanda** kalır.
- Her dakika çalışan bir cron var. Su hatırlatmasının zamanı geldiyse ya da bir görev veya vakit zamanı dolduysa telefona **boş** bir push gönderir.
- Bildirimin içeriğine (kalan su, görev metni, vakit adı) telefondaki service worker cihazdaki veriye bakarak karar verir. Sunucuda yalnızca push aboneliği, hatırlatma saat aralığı, son içme zamanı ve alarm zamanları (sadece saat damgası) durur.

## Kurulum (bir kez, ~10 dk)

Gereken: ücretsiz bir Cloudflare hesabı ve Node 18+.

```bash
cd push-server

# 0) Ayar dosyasını şablondan oluştur (wrangler.toml git'e gönderilmez)
cp wrangler.example.toml wrangler.toml

# 1) Cloudflare'e giriş
npx wrangler login

# 2) Veritabanı oluştur, çıktıdaki database_id'yi wrangler.toml'a yapıştır
npx wrangler d1 create trackntie-push
npx wrangler d1 execute trackntie-push --remote --file=schema.sql

# 3) VAPID anahtarları (proje kökünde)
cd .. && npm run vapid && cd push-server
#    - VAPID_PUBLIC_KEY değerini wrangler.toml [vars] içine yaz
#    - private JWK'yı gizli değer olarak kaydet:
npx wrangler secret put VAPID_PRIVATE_JWK

# 4) Davet kodu (sunucuyu sadece arkadaşların kullanabilsin diye)
npx wrangler secret put INVITE_CODE

# 5) wrangler.toml'da VAPID_SUBJECT'i kendi mail adresinle (mailto:...) ve
#    ALLOWED_ORIGIN'i uygulamanın adresiyle (ör. https://kullanici.github.io) değiştir

# 6) Yayınla
npx wrangler deploy
```

Deploy çıktısındaki adresi (`https://trackntie-push.<hesap>.workers.dev`) ve davet kodunu uygulamada **Ayarlar → Push sunucusu** bölümüne gir, ardından **Bağlan ve bildirimleri aç**'a dokun.

## iPhone notları

- Uygulama Safari'den **Paylaş → Ana Ekrana Ekle** ile kurulmalı ve oradan açılmalı (iOS 16.4+). Safari sekmesinde push çalışmaz.
- Bildirim izni bir dokunuşla istenir. "Bağlan" butonu bunu yapar.
- iOS her push'ta bir bildirim gösterilmesini şart koşar. Sunucu bu yüzden yalnızca gerçekten bir şey olduğunda push gönderir.

## Uç noktalar

| Yol | Ne yapar |
|---|---|
| `GET /vapid` | Public VAPID anahtarı |
| `POST /subscribe` | `{subscription, prefs}` → `{id}` |
| `POST /prefs` | `{id, prefs}`: hatırlatma aralığı ve saatleri |
| `POST /state` | `{id, lastDrinkAt?, pausedUntil?, alarms?}` |
| `POST /unsubscribe` | `{id}` |

`INVITE_CODE` tanımlıysa her istekte `x-invite` başlığı gerekir.
