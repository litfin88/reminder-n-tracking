// Track&Tie service worker: çevrimdışı önbellek + bildirimler.
// Push mesajları boş gelir (sunucu içerik bilmez); ne gösterileceğine burada, cihazdaki veriye bakılarak karar verilir.
const CACHE = 'trackntie-v1';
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

async function showWater(s, day) {
  const { eff, goal } = waterState(s, day);
  const first = s.waterPresets?.[0] || { ml: 200 };
  await set('lastWaterNotified', Date.now());
  return self.registration.showNotification(eff >= goal ? 'Hedefe ulaştın 🎉' : 'Su içme zamanı 💧', {
    body: `Bugün ${(eff / 1000).toFixed(1)} / ${(goal / 1000).toFixed(1)} L. Kalan ${Math.max(0, goal - eff)} ml.`,
    tag: 'water',
    renotify: true,
    icon: './icons/icon-192.png',
    badge: './icons/badge-96.png',
    actions: eff >= goal ? [] : [{ action: 'add', title: `+${first.ml} ml içtim` }],
  });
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

async function addWaterFromNotification() {
  const s = await get('settings');
  const preset = s?.waterPresets?.[0] || { label: 'Bardak', ml: 200 };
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
  if (e.action === 'todo-done') return e.waitUntil(markTodoDone(e.notification.data?.todoId));
  e.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (wins[0]) return wins[0].focus();
      return self.clients.openWindow('./');
    })(),
  );
});
