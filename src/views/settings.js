import { allEntries, clearAll, del, get, saveSettings, set } from '../store.js';
import { MODELS, friendlyError, testKey } from '../ai.js';
import { disablePush, enablePush, askPermission, isStandalone, notifSupported, pushSupported } from '../notify.js';
import { PRAYERS, fromGeolocation, searchCity } from '../prayer.js';
import { waterFromWeight } from '../nutrition.js';
import { icon } from '../icons.js';
import { $, $$, esc, toast } from '../ui.js';

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function permissionLine() {
  if (!notifSupported()) {
    return isIOS && !isStandalone()
      ? 'iPhone\'da bildirim için önce Paylaş → "Ana Ekrana Ekle" ile kur, uygulamayı oradan aç.'
      : 'Bu tarayıcı bildirim desteklemiyor.';
  }
  return { granted: 'Bildirim izni verildi.', denied: 'Bildirim izni reddedildi. Tarayıcı/telefon ayarlarından açman gerekiyor.', default: 'Bildirim izni henüz istenmedi.' }[
    Notification.permission
  ];
}

export async function render(ctx) {
  const { settings: s } = ctx;
  const key = await get('apiKey');
  const masked = key ? key.slice(0, 10) + '…' + key.slice(-4) : '';
  const opt = (vals, cur, fmt = (v) => v) => vals.map((v) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${fmt(v)}</option>`).join('');

  $('#view').innerHTML = `
    <header class="awning"><h1>Ayarlar</h1><p>Bu cihazda saklanır</p></header>

    <section class="panel">
      <h2>Claude API</h2>
      ${key ? `<p class="small">Kayıtlı key: <code>${esc(masked)}</code></p>` : ''}
      <form id="key-form" class="inline-form">
        <input name="key" type="password" autocomplete="off" spellcheck="false" placeholder="${key ? 'Yeni key ile değiştir' : 'sk-ant-…'}">
        <button class="btn">Kaydet</button>
      </form>
      <div class="row">
        ${key ? '<button class="btn ghost" id="test-key">Test et</button><button class="btn ghost danger" id="del-key">Sil</button>' : ''}
      </div>
      <label>Model<select data-path="model">${MODELS.map((m) => `<option value="${m.id}" ${m.id === s.model ? 'selected' : ''}>${m.label}</option>`).join('')}</select></label>
      <p class="muted small">Key yalnızca bu cihazda saklanır, istekler doğrudan Anthropic'e gider. Console'da bu uygulama için ayrı bir key oluşturup aylık harcama limiti koymanı öneririm.</p>
    </section>

    <section class="panel">
      <h2>Su</h2>
      <label class="check"><input type="checkbox" data-path="autoWaterGoal" ${s.autoWaterGoal ? 'checked' : ''}> Hedefi kilomdan hesapla (33 ml/kg)</label>
      <label>Günlük hedef (ml)<input type="number" inputmode="numeric" step="50" min="500" max="8000" data-path="waterGoal" data-type="number" value="${s.waterGoal}" ${s.autoWaterGoal && s.profile.weight ? 'disabled' : ''}></label>
      ${s.autoWaterGoal && !s.profile.weight ? '<p class="muted small">Kalori → Hedefim bölümünden kilonu girince hesaplanır.</p>' : ''}
      <label class="check"><input type="checkbox" data-path="countDrinks" ${s.countDrinks ? 'checked' : ''}> Çay, kahve gibi içecekleri katsayıyla hedefe say</label>
      <label class="check"><input type="checkbox" data-path="drinkCaloriesToFood" ${s.drinkCaloriesToFood ? 'checked' : ''}> Kalorili içecekleri kalori günlüğüne de ekle</label>
      <h3>Hazır miktarlar</h3>
      ${s.waterPresets
        .map(
          (p, i) => `<div class="grid2">
            <label>Ad<input data-path="waterPresets.${i}.label" value="${esc(p.label)}" maxlength="16"></label>
            <label>ml<input type="number" inputmode="numeric" step="10" min="10" data-path="waterPresets.${i}.ml" data-type="number" value="${p.ml}"></label></div>`,
        )
        .join('')}
    </section>

    <section class="panel">
      <h2>Hatırlatmalar</h2>
      <p class="small">${permissionLine()}</p>
      ${notifSupported() && Notification.permission !== 'granted' ? '<button class="btn" id="perm">Bildirim izni ver</button>' : ''}
      <label class="check"><input type="checkbox" data-path="reminders.enabled" ${s.reminders.enabled ? 'checked' : ''}> Su hatırlatmaları açık</label>
      <div class="grid2">
        <label>Başlangıç<input type="time" data-path="reminders.start" value="${s.reminders.start}"></label>
        <label>Bitiş<input type="time" data-path="reminders.end" value="${s.reminders.end}"></label>
      </div>
      <label>Son içmeden sonra hatırlat<select data-path="reminders.interval" data-type="number">${opt([30, 45, 60, 90, 120, 180], s.reminders.interval, (v) => (v < 60 ? `${v} dk` : `${v / 60} saat`.replace('.5', ',5')))}</select></label>
      <p class="muted small">Her bildirim o an ne kadar içmen gerektiğini söyler: kalan miktar, bitiş saatine kadarki hatırlatmalara bölünür (tek seferde 150–500 ml). Hedefe ulaşınca o günün hatırlatmaları durur. Push sunucusu olmadan bildirimler yalnızca uygulama açıkken (Android'de bazen arka planda) gelir.</p>
    </section>

    <section class="panel">
      <h2>Push sunucusu</h2>
      <p class="muted small">Uygulama kapalıyken su, görev ve ezan bildirimlerinin gelmesi için gerekir. iPhone'da tek yol bu. Kurulum: <code>push-server/README.md</code></p>
      <label>Sunucu adresi<input type="url" data-path="push.url" value="${esc(s.push.url)}" placeholder="https://trackntie-push.….workers.dev" ${s.push.enabled ? 'disabled' : ''}></label>
      <label>Davet kodu<input data-path="push.invite" value="${esc(s.push.invite)}" autocomplete="off" ${s.push.enabled ? 'disabled' : ''}></label>
      ${
        pushSupported()
          ? s.push.enabled
            ? '<p class="small">Durum: bağlı.</p><button class="btn ghost danger" id="push-off">Bağlantıyı kes</button>'
            : '<button class="btn" id="push-on">Bağlan ve bildirimleri aç</button>'
          : `<p class="warn small">${isIOS ? 'iPhone\'da önce Ana Ekrana Ekle ile kur ve oradan aç.' : 'Bu tarayıcı push desteklemiyor.'}</p>`
      }
    </section>

    <section class="panel">
      <h2>Ezan vakitleri</h2>
      <label class="check"><input type="checkbox" data-path="prayer.enabled" ${s.prayer.enabled ? 'checked' : ''}> Vakitleri göster ve bildir</label>
      <p class="small">Şehir: <strong>${s.prayer.city ? esc(s.prayer.city.name) : 'seçilmedi'}</strong></p>
      <form id="city-form" class="inline-form">
        <input name="q" placeholder="Şehir ara (ör. Bursa)" autocomplete="off">
        <button class="btn">Ara</button>
      </form>
      <div id="city-results"></div>
      <button class="btn ghost" id="geo">${icon('pin')} Konumumu kullan</button>
      <h3>Bildirim gönderilecek vakitler</h3>
      <div class="check-grid">${PRAYERS.map(
        (p) => `<label class="check"><input type="checkbox" data-prayer="${p.key}" ${s.prayer.notify.includes(p.key) ? 'checked' : ''}> ${p.label}</label>`,
      ).join('')}</div>
      <label>Ne zaman<select data-path="prayer.offset" data-type="number">${opt([0, 5, 10, 15, 30], s.prayer.offset, (v) => (v ? `${v} dk önce` : 'Vakit girince'))}</select></label>
      <p class="muted small">Diyanet yöntemiyle cihazda hesaplanır, resmî takvimden 1-3 dk sapabilir.</p>
    </section>

    <section class="panel">
      <h2>Veri</h2>
      <p class="muted small">Tüm veriler sadece bu cihazda. Telefon değiştirmeden önce yedek al.</p>
      <div class="row wrap">
        <button class="btn" id="export">Yedeği indir</button>
        <label class="btn ghost">Yedeği yükle<input type="file" accept="application/json" id="import" hidden></label>
        <button class="btn ghost danger" id="wipe">Tümünü sil</button>
      </div>
    </section>
    <p class="muted small center">Track&amp;Tie · v0.2</p>`;

  // ---- Genel ayar bağlama: data-path="a.b.c" ----
  $$('[data-path]').forEach((el) =>
    el.addEventListener('change', async () => {
      const path = el.dataset.path.split('.');
      let v = el.type === 'checkbox' ? el.checked : el.value;
      if (el.dataset.type === 'number') v = Number(v);
      let obj = s;
      for (const k of path.slice(0, -1)) obj = obj[k];
      obj[path.at(-1)] = v;
      if (el.dataset.path === 'autoWaterGoal' && v && s.profile.weight) s.waterGoal = waterFromWeight(s.profile.weight);
      await saveSettings(s);
      await ctx.afterSettingsChange(el.dataset.path);
      if (['autoWaterGoal', 'prayer.enabled'].includes(el.dataset.path)) render(ctx);
    }),
  );

  $$('[data-prayer]').forEach((el) =>
    el.addEventListener('change', async () => {
      s.prayer.notify = $$('[data-prayer]').filter((x) => x.checked).map((x) => x.dataset.prayer);
      await saveSettings(s);
      await ctx.afterSettingsChange('prayer.notify');
    }),
  );

  // ---- API key ----
  $('#key-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = new FormData(e.target).get('key').trim();
    if (!v) return;
    if (!v.startsWith('sk-ant-')) return toast('Bu bir Anthropic API key gibi görünmüyor.');
    await set('apiKey', v);
    toast('Key kaydedildi');
    render(ctx);
  });
  $('#test-key')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      await testKey(s.model);
      toast('Key çalışıyor.');
    } catch (err) {
      toast(friendlyError(err));
    }
    e.target.disabled = false;
  });
  $('#del-key')?.addEventListener('click', async () => {
    if (!confirm('API key bu cihazdan silinsin mi?')) return;
    await del('apiKey');
    render(ctx);
  });

  // ---- Bildirimler ----
  $('#perm')?.addEventListener('click', async () => {
    await askPermission();
    await ctx.afterSettingsChange('permission');
    render(ctx);
  });
  $('#push-on')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      await enablePush();
      toast('Push bildirimleri açık.');
      ctx.settings = await ctx.reloadSettings();
      await ctx.afterSettingsChange('push');
      render(ctx);
    } catch (err) {
      toast(err.message);
      e.target.disabled = false;
    }
  });
  $('#push-off')?.addEventListener('click', async () => {
    await disablePush();
    ctx.settings = await ctx.reloadSettings();
    await ctx.afterSettingsChange('push');
    render(ctx);
  });

  // ---- Şehir ----
  const pickCity = async (city) => {
    s.prayer.city = city;
    s.prayer.enabled = true;
    await saveSettings(s);
    await ctx.afterSettingsChange('prayer.city');
    toast(`${city.name} seçildi`);
    render(ctx);
  };
  $('#city-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = new FormData(e.target).get('q').trim();
    if (!q) return;
    const box = $('#city-results');
    box.innerHTML = '<p class="muted small"><span class="spinner" aria-hidden="true"></span> Aranıyor…</p>';
    try {
      const res = await searchCity(q);
      box.innerHTML = res.length
        ? `<ul class="rows">${res.map((c, i) => `<li><button class="row-btn" data-city="${i}"><span class="grow">${esc(c.name)}</span>${icon('chevron')}</button></li>`).join('')}</ul>`
        : '<p class="muted small">Sonuç yok.</p>';
      $$('[data-city]', box).forEach((li) => li.addEventListener('click', () => pickCity(res[li.dataset.city])));
    } catch (err) {
      box.innerHTML = `<p class="warn small">${esc(err.message)}</p>`;
    }
  });
  $('#geo').addEventListener('click', async () => {
    try {
      await pickCity(await fromGeolocation());
    } catch (err) {
      toast(err.message);
    }
  });

  // ---- Yedek ----
  $('#export').addEventListener('click', async () => {
    const data = await allEntries();
    delete data.apiKey; // key yedeğe girmez
    const blob = new Blob([JSON.stringify({ app: 'trackntie', v: 1, at: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `trackntie-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#import').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      if (json.app !== 'trackntie' || typeof json.data !== 'object') throw new Error('Bu bir Track&Tie yedeği değil.');
      if (!confirm('Yedekteki veriler mevcut verilerin üzerine yazılacak. Devam?')) return;
      for (const [k, v] of Object.entries(json.data)) if (k !== 'apiKey') await set(k, v);
      toast('Yedek yüklendi');
      ctx.settings = await ctx.reloadSettings();
      await ctx.afterSettingsChange('import');
      render(ctx);
    } catch (err) {
      toast(err.message);
    }
  });
  $('#wipe').addEventListener('click', async () => {
    if (!confirm('Bu cihazdaki TÜM veriler (API key dahil) silinecek. Emin misin?')) return;
    if (s.push.enabled) await disablePush().catch(() => {});
    await clearAll();
    location.reload();
  });
}
