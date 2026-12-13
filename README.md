# Track&Tie

Kişisel günlük takip PWA'sı: su hatırlatma ve takibi, kalori/makro (fotoğraftan AI tahmini), ajanda, ezan vakitleri, ilaç/vitamin hatırlatmaları, alışveriş listesi, kıble pusulası ve kısa raporlar. Tüm veriler cihazda (IndexedDB) durur. Hesap yok.

## Geliştirme

```bash
npm install
npm run dev        # http://localhost:5173 (telefondan aynı ağda IP ile açılabilir)
npm run build      # dist/
```

## GitHub Pages'e yayınlama

1. Repoyu GitHub'a gönder (`main` dalı).
2. GitHub'da **Settings → Pages → Build and deployment → Source: GitHub Actions** seç.
3. `main`'e her push'ta `.github/workflows/deploy.yml` derleyip yayınlar. Adres: `https://<kullanici>.github.io/<repo>/`.

Uygulama göreli yollarla derlenir (`vite.config.js` → `base: './'`), alt klasörde sorunsuz çalışır.

## iPhone'a kurulum

Safari'de adresi aç → **Paylaş → Ana Ekrana Ekle**. Bildirimler yalnızca ana ekrandan açılan uygulamada çalışır.

## İlk ayarlar (uygulama içinde)

1. **Ayarlar → Claude API**: Anthropic API key'ini gir ve **Test et**'e dokun. Key yalnızca bu cihazda saklanır, istekler doğrudan Anthropic'e gider. Console'da bu uygulama için ayrı bir key oluşturup aylık harcama limiti koy.
2. **Kalori → Hedefim**: yaş, boy, kilo, hedef. Ardından **Bu hedefleri uygula**.
3. **Ayarlar → Ezan vakitleri**: şehir ara ya da konumunu kullan.
4. **Ayarlar → Push sunucusu**: kapalı uygulamaya bildirim gelmesi için gerekli. Kurulum: [`push-server/README.md`](push-server/README.md).

## Yapı

```
index.html            uygulama kabuğu
src/main.js           yönlendirme, zamanlayıcılar
src/store.js          IndexedDB, varsayılanlar, hesaplar
src/ai.js             Claude API (fotoğraf/metin → makro, rapor yorumu)
src/notify.js         yerel hatırlatmalar + push aboneliği
src/prayer.js         ezan vakitleri (adhan, Diyanet yöntemi)
src/nutrition.js      BMR/TDEE, makro ve mikro önerileri
src/meds.js           ilaç/vitamin dozları ve bildirim takvimi
src/views/*.js        ekranlar
public/sw.js          service worker: önbellek, push, bildirim eylemleri
push-server/          Cloudflare Worker + D1 push sunucusu
```

Yeni bir modül eklemek için `src/views/` altına bir ekran yaz, `src/main.js`'teki `routes`'a ekle ve `src/views/more.js`'teki listeye koy.
