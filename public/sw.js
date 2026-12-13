// Track&Tie service worker: çevrimdışı önbellek + bildirimler.
// Push mesajları boş gelir (sunucu içerik bilmez); ne gösterileceğine burada, cihazdaki veriye bakılarak karar verilir.
const CACHE = 'trackntie-v2';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/badge-96.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // API çağrıları önbelleğe girmez
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }
  // Vite dosya adları hash'li olduğundan önce önbellek güvenli
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

// ---- IndexedDB (uygulamayla aynı veritabanı) ----
function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('trackntie', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function get(key) {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const r = d.transaction('kv').objectStore('kv').get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function set(key, value) {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put(value, key);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

function dayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function atTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.getTime();
}
const fmtTime = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

async function today() {
  const d = (await get('day:' + dayKey())) || {};
  return { water: d.water || [], food: d.food || [], bonus: d.bonus || 0, goal: d.goal };
}
function waterState(s, day) {
  let eff = 0;
  for (const w of day.water) {
    if (w.kind === 'water') eff += w.ml;
    else if (s.countDrinks !== false) eff += Math.round(w.ml * (w.factor ?? 1));
  }
  const goal = s.waterGoal + (day.bonus || 0);
  const last = day.water.reduce((m, w) => Math.max(m, w.t), 0);
  return { eff, goal, last };
}

// src/store.js sipPlan + src/notify.js waterNotice ile aynı hesap (SW modül içe aktaramıyor).
function waterNotice(s, day, now = Date.now()) {
  const { eff, goal } = waterState(s, day);
  const left = Math.max(0, goal - eff);
  const r = s.reminders || { start: '09:00', end: '22:00', interval: 90 };
  const from = Math.max(now, atTime(r.start));
  const slots = Math.max(1, Math.floor((atTime(r.end) - from) / (r.interval * 60e3)) + 1);
  const sip = Math.min(left, 500, Math.max(150, Math.ceil(left / slots / 50) * 50));
  const first = s.waterPresets?.[0] || { label: 'Bardak', ml: 200 };
  const n = Math.round((sip / first.ml) * 2) / 2;
  const vessels = n >= 0.5 ? `${String(n).replace('.', ',')} ${first.label.toLocaleLowerCase('tr')}` : '';
  const L = (ml) => (ml / 1000).toFixed(1).replace('.', ',');
  return {
    sip,
    title: `Şimdi ${sip} ml su iç 💧`,
    body: `${vessels ? `Yaklaşık ${vessels}. ` : ''}Bugün ${L(eff)} / ${L(goal)} L · kalan ${left.toLocaleString('tr-TR')} ml, bitiş ${r.end}.`,
    actions: [
      { action: 'add-sip', title: `+${sip} ml içtim` },
      ...(first.ml !== sip ? [{ action: 'add', title: `+${first.ml} ml ${first.label.toLocaleLowerCase('tr')}` }] : []),
    ],
  };
}

async function showWater(s, day) {
  const { eff, goal } = waterState(s, day);
  await set('lastWaterNotified', Date.now());
  const opts = { tag: 'water', renotify: true, icon: './icons/icon-192.png', badge: './icons/badge-96.png' };
  if (eff >= goal) {
    return self.registration.showNotification('Bugünkü su hedefi tamam', {
      ...opts,
      body: `${(eff / 1000).toFixed(1).replace('.', ',')} / ${(goal / 1000).toFixed(1).replace('.', ',')} L içtin.`,
    });
  }
  const n = waterNotice(s, day);
  return self.registration.showNotification(n.title, { ...opts, body: n.body, data: { sip: n.sip }, actions: n.actions });
}

// Su hatırlatması gerekiyorsa gösterir. Döndürdüğü değer: kaç bildirim gösterildi.
async function checkWater(now) {
  const s = await get('settings');
  if (!s?.reminders?.enabled) return 0;
  const r = s.reminders;
  const start = atTime(r.start);
  if (now < start || now >= atTime(r.end)) return 0;
  const day = await today();
  const { eff, goal, last } = waterState(s, day);
  if (eff >= goal) return 0;
  const lastNotified = (await get('lastWaterNotified')) || 0;
  const slack = 6 * 60e3; // cron/zamanlayıcı kayması için tolerans
  if (now - Math.max(last, lastNotified, start) < r.interval * 60e3 - slack) return 0;
  await showWater(s, day);
  return 1;
}

// Zamanı gelmiş görev ve ezan bildirimleri.
async function checkAlarms(now) {
  let shown = 0;
  const soon = now + 30e3;

  const todos = (await get('todos')) || [];
  let changed = false;
  for (const t of todos) {
    if (t.done || !t.dueAt || t.notified || t.dueAt > soon) continue;
    t.notified = true;
    changed = true;
    if (now - t.dueAt > 6 * 3600e3) continue; // çok eskiyse sessizce geç
    shown++;
    await self.registration.showNotification('Hatırlatma ⏰', {
      body: t.text,
      tag: 'todo-' + t.id,
      icon: './icons/icon-192.png',
      badge: './icons/badge-96.png',
      data: { todoId: t.id },
      actions: [{ action: 'todo-done', title: 'Tamamlandı' }],
    });
  }
  if (changed) await set('todos', todos);

  const schedule = (await get('prayerSchedule')) || [];
  const s = await get('settings');
  const due = schedule.filter((p) => p.t <= soon);
  if (due.length) {
    await set('prayerSchedule', schedule.filter((p) => p.t > soon));
    const last = due[due.length - 1];
    if (now - last.t < 15 * 60e3) {
      shown++;
      const offset = s?.prayer?.offset || 0;
      await self.registration.showNotification(offset ? `${last.label} vaktine ${offset} dk 🕌` : `${last.label} vakti 🕌`, {
        body: `${s?.prayer?.city?.name || ''} · ${fmtTime(last.at)}`,
        tag: 'prayer',
        icon: './icons/icon-192.png',
        badge: './icons/badge-96.png',
      });
    }
  }
  shown += await checkMeds(now);
  return shown;
}

// İlaç dozları: aynı saatteki dozlar tek bildirimde. Alınmış olanlar atlanır.
async function checkMeds(now) {
  const schedule = (await get('medSchedule')) || [];
  const soon = now + 30e3;
  const due = schedule.filter((m) => m.t <= soon);
  if (!due.length) return 0;
  await set('medSchedule', schedule.filter((m) => m.t > soon));
  let shown = 0;
  for (const g of due) {
    if (now - g.t > 2 * 3600e3) continue; // çok eskiyse sessizce geç
    const log = (await get('medlog:' + g.day)) || {};
    const items = g.items.filter((x) => !log[x.key]);
    if (!items.length) continue;
    shown++;
    await self.registration.showNotification('İlaç zamanı 💊', {
      body: items.map((x) => (x.dose ? `${x.name} · ${x.dose}` : x.name)).join('\n'),
      tag: 'med-' + g.t,
      icon: './icons/icon-192.png',
      badge: './icons/badge-96.png',
      data: { day: g.day, keys: items.map((x) => x.key) },
      actions: [{ action: 'med-taken', title: items.length > 1 ? 'Hepsini aldım' : 'Aldım' }],
    });
  }
  return shown;
}

self.addEventListener('push', (e) => {
  e.waitUntil(
    (async () => {
      const now = Date.now();
      const shown = (await checkAlarms(now)) + (await checkWater(now));
      // Tarayıcılar (özellikle iOS) her push'ta bildirim gösterilmesini şart koşar.
      if (!shown) {
        const s = await get('settings');
        if (s) await showWater(s, await today());
      }
      notifyClients();
    })(),
  );
});

self.addEventListener('periodicsync', (e) => {
  if (e.tag !== 'water-check') return;
  e.waitUntil((async () => {
    const now = Date.now();
    await checkAlarms(now);
    await checkWater(now);
  })());
});

self.addEventListener('message', (e) => {
  if (e.data?.type === 'check-alarms') e.waitUntil(checkAlarms(Date.now()).then(notifyClients));
});

async function notifyClients() {
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'refresh' });
}

async function addWaterFromNotification(sip) {
  const s = await get('settings');
  const first = s?.waterPresets?.[0] || { label: 'Bardak', ml: 200 };
  const preset = sip > 0 ? { label: 'Su', ml: sip } : first;
  const key = 'day:' + dayKey();
  const day = (await get(key)) || {};
  day.water = day.water || [];
  day.food = day.food || [];
  day.water.push({ id: Date.now().toString(36), t: Date.now(), ml: preset.ml, label: preset.label, kind: 'water', factor: 1 });
  await set(key, day);

  if (s?.push?.enabled && s.push.id && s.push.url) {
    const { eff, goal } = waterState(s, { ...day, bonus: day.bonus || 0 });
    const end = new Date();
    end.setHours(23, 59, 59, 0);
    await fetch(s.push.url.replace(/\/+$/, '') + '/state', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-invite': s.push.invite || '' },
      body: JSON.stringify({ id: s.push.id, lastDrinkAt: Date.now(), pausedUntil: eff >= goal ? end.getTime() : 0 }),
    }).catch(() => {});
  }
  notifyClients();
}

async function markMedsTaken(day, keys = []) {
  const k = 'medlog:' + day;
  const log = (await get(k)) || {};
  for (const key of keys) log[key] ??= Date.now();
  await set(k, log);
  notifyClients();
}

async function markTodoDone(id) {
  const todos = (await get('todos')) || [];
  const t = todos.find((x) => x.id === id);
  if (t) {
    t.done = true;
    t.doneAt = Date.now();
    await set('todos', todos);
  }
  notifyClients();
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  if (e.action === 'add') return e.waitUntil(addWaterFromNotification());
  if (e.action === 'add-sip') return e.waitUntil(addWaterFromNotification(e.notification.data?.sip));
  if (e.action === 'med-taken') return e.waitUntil(markMedsTaken(e.notification.data?.day, e.notification.data?.keys));
  if (e.action === 'todo-done') return e.waitUntil(markTodoDone(e.notification.data?.todoId));
  e.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (wins[0]) return wins[0].focus();
      return self.clients.openWindow('./');
    })(),
  );
});
