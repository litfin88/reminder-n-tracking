// Su hatırlatmaları. Üç katman:
// 1) Uygulama açıkken: sayfa içi zamanlayıcı (her platform).
// 2) Android Chrome'da kurulu PWA: Periodic Background Sync (tarayıcı sıklığa kendi karar verir).
// 3) Uygulama kapalıyken güvenilir yol: push sunucusu (push-server/). iOS'ta tek yol bu.
import { atTime, get, getDay, getSettings, inVessels, saveSettings, sipPlan, waterGoalFor, waterTotals } from './store.js';

let timer = null;

export const notifSupported = () => 'Notification' in window && 'serviceWorker' in navigator;
export const pushSupported = () => notifSupported() && 'PushManager' in window;
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export async function askPermission() {
  if (!notifSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

function lastDrinkAt(day) {
  return day.water.reduce((m, w) => Math.max(m, w.t), 0);
}

// Bir sonraki hatırlatma zamanı (bugün içinde), yoksa null.
export function nextReminder(settings, day, now = Date.now()) {
  const r = settings.reminders;
  if (!r.enabled) return null;
  const { effective } = waterTotals(day, settings.countDrinks);
  if (effective >= waterGoalFor(settings, day)) return null;
  const start = atTime(r.start);
  const end = atTime(r.end);
  const last = lastDrinkAt(day);
  const t = Math.max(start, last ? last + r.interval * 60e3 : start, now + 1000);
  return t < end ? t : null;
}

// Bildirim metni: başlık ne kadar içileceğini söyler, böylece uygulamayı açmadan hedef tamamlanır.
// public/sw.js içindeki waterNotice ile aynı metni üretir.
export function waterNotice(settings, day, now = Date.now()) {
  const { effective } = waterTotals(day, settings.countDrinks);
  const goal = waterGoalFor(settings, day);
  const { left, sip } = sipPlan(settings, day, now);
  const first = settings.waterPresets[0];
  const L = (ml) => (ml / 1000).toFixed(1).replace('.', ',');
  const vessels = inVessels(sip, first);
  return {
    sip,
    title: `Şimdi ${sip} ml su iç 💧`,
    body: `${vessels ? `Yaklaşık ${vessels}. ` : ''}Bugün ${L(effective)} / ${L(goal)} L · kalan ${left.toLocaleString('tr-TR')} ml, bitiş ${settings.reminders.end}.`,
    actions: [
      { action: 'add-sip', title: `+${sip} ml içtim` },
      ...(first.ml !== sip ? [{ action: 'add', title: `+${first.ml} ml ${first.label.toLocaleLowerCase('tr')}` }] : []),
    ],
  };
}

export async function showReminder(settings, day) {
  const reg = await navigator.serviceWorker.ready;
  const n = waterNotice(settings, day);
  await reg.showNotification(n.title, {
    body: n.body,
    tag: 'water',
    renotify: true,
    icon: './icons/icon-192.png',
    badge: './icons/badge-96.png',
    data: { sip: n.sip },
    actions: n.actions,
  });
}

// Uygulama açıkken çalışan zamanlayıcı. Push açıksa çift bildirim olmasın diye kapalı.
export async function scheduleLocal(onFire) {
  clearTimeout(timer);
  const settings = await getSettings();
  if (settings.push.enabled || Notification?.permission !== 'granted') return null;
  const day = await getDay();
  const t = nextReminder(settings, day);
  if (!t) return null;
  timer = setTimeout(async () => {
    const s = await getSettings();
    const d = await getDay();
    if (nextReminder(s, d, Date.now() - 2000) !== null) await showReminder(s, d);
    onFire?.();
    scheduleLocal(onFire);
  }, Math.min(t - Date.now(), 2 ** 31 - 1));
  return t;
}

export async function registerPeriodicSync() {
  const reg = await navigator.serviceWorker.ready;
  if (!('periodicSync' in reg)) return false;
  try {
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state !== 'granted') return false;
    const s = await getSettings();
    if (s.reminders.enabled && !s.push.enabled) {
      await reg.periodicSync.register('water-check', { minInterval: s.reminders.interval * 60e3 });
    } else {
      await reg.periodicSync.unregister('water-check');
    }
    return true;
  } catch {
    return false;
  }
}

// ---- Push sunucusu ----
function b64urlToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function api(settings, path, body) {
  const base = settings.push.url.replace(/\/+$/, '');
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', 'x-invite': settings.push.invite || '' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Push sunucusu: ${res.status} ${await res.text()}`);
  return res.json();
}

export async function enablePush() {
  const settings = await getSettings();
  if (!settings.push.url) throw new Error('Önce push sunucusu adresini gir.');
  if ((await askPermission()) !== 'granted') throw new Error('Bildirim izni verilmedi.');
  const { publicKey } = await api(settings, '/vapid');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(publicKey) });
  }
  const { id } = await api(settings, '/subscribe', {
    subscription: sub.toJSON(),
    prefs: prefsFor(settings),
  });
  settings.push = { ...settings.push, enabled: true, id };
  await saveSettings(settings);
  await syncPushState();
}

export async function disablePush() {
  const settings = await getSettings();
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (settings.push.id) await api(settings, '/unsubscribe', { id: settings.push.id }).catch(() => {});
  await sub?.unsubscribe();
  settings.push = { ...settings.push, enabled: false, id: null };
  await saveSettings(settings);
}

function prefsFor(s) {
  return {
    enabled: s.reminders.enabled,
    start: s.reminders.start,
    end: s.reminders.end,
    interval: s.reminders.interval,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export async function updatePushPrefs() {
  const s = await getSettings();
  if (!s.push.enabled || !s.push.id) return;
  await api(s, '/prefs', { id: s.push.id, prefs: prefsFor(s) }).catch(console.warn);
}

// Son içme zamanını ve hedefe ulaşıldıysa günün geri kalanı için duraklatmayı sunucuya bildirir.
export async function syncPushState() {
  const s = await getSettings();
  if (!s.push.enabled || !s.push.id) return;
  const day = await getDay();
  const reached = waterTotals(day, s.countDrinks).effective >= waterGoalFor(s, day);
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 0);
  await api(s, '/state', {
    id: s.push.id,
    lastDrinkAt: lastDrinkAt(day),
    pausedUntil: reached ? endOfDay.getTime() : 0,
    alarms: await alarmTimes(),
  }).catch(console.warn);
}

// Sunucuya yalnızca zamanlar gider (görev metni, vakit adı gitmez). İçeriği SW cihazda bulur.
async function alarmTimes() {
  const now = Date.now();
  const todos = ((await get('todos')) || []).filter((t) => !t.done && t.due && t.dueAt > now).map((t) => t.dueAt);
  const prayers = ((await get('prayerSchedule')) || []).map((p) => p.t);
  const meds = ((await get('medSchedule')) || []).map((m) => m.t);
  return [...todos, ...prayers, ...meds].filter((t) => t > now).sort((a, b) => a - b).slice(0, 300);
}

// ---- Uygulama açıkken görev ve vakit bildirimleri ----
let alarmTimer = null;
export async function scheduleAlarms() {
  clearTimeout(alarmTimer);
  if (Notification?.permission !== 'granted') return;
  const now = Date.now();
  const todos = ((await get('todos')) || []).filter((t) => !t.done && t.dueAt && !t.notified && t.dueAt > now - 60e3);
  const prayers = ((await get('prayerSchedule')) || []).filter((p) => p.t > now - 60e3);
  const meds = ((await get('medSchedule')) || []).filter((m) => m.t > now - 60e3);
  const next = Math.min(...todos.map((t) => t.dueAt), ...prayers.map((p) => p.t), ...meds.map((m) => m.t));
  if (!isFinite(next)) return;
  alarmTimer = setTimeout(async () => {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage({ type: 'check-alarms' }); // gösterme ve "bildirildi" işaretleme SW'de, tek yerde
    setTimeout(scheduleAlarms, 2000);
  }, Math.max(0, Math.min(next - now, 2 ** 31 - 1)));
}
