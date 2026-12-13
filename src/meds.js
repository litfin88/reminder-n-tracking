// İlaç / vitamin: tanımlar 'meds', alınan dozlar 'medlog:YYYY-MM-DD' ({ "<id>@HH:MM": alınma zamanı }).
// 'medSchedule' önümüzdeki günlerin doz zamanlarıdır; service worker ve push sunucusu bildirim için bunu kullanır.
import { atTime, dayKey, get, set } from './store.js';

// getDay() sırasıyla değil, haftanın Pazartesi'den başlayan düzeniyle
export const WEEKDAYS = [
  [1, 'Pzt'],
  [2, 'Sal'],
  [3, 'Çar'],
  [4, 'Per'],
  [5, 'Cum'],
  [6, 'Cmt'],
  [0, 'Paz'],
];

export const NOTES = [
  ['', 'Fark etmez'],
  ['aç', 'Aç karnına'],
  ['tok', 'Tok karnına'],
  ['yemekle', 'Yemekle birlikte'],
];

export const getMeds = async () => (await get('meds')) || [];
export const saveMeds = (meds) => set('meds', meds);
export const getMedLog = async (key = dayKey()) => (await get('medlog:' + key)) || {};

const everyDay = (m) => !m.days?.length || m.days.length === 7;
const onDay = (m, date) => everyDay(m) || m.days.includes(date.getDay());

export function scheduleText(m) {
  const days = everyDay(m) ? 'Her gün' : WEEKDAYS.filter(([d]) => m.days.includes(d)).map(([, l]) => l).join(', ');
  return `${days} · ${[...m.times].sort().join(', ')}`;
}

// Bir günün dozları, saate göre sıralı.
export function dosesFor(meds, date = new Date()) {
  const out = [];
  for (const m of meds) {
    if (m.active === false || !onDay(m, date)) continue;
    for (const time of m.times) out.push({ med: m, time, key: `${m.id}@${time}`, t: atTime(time, date) });
  }
  return out.sort((a, b) => a.t - b.t || a.med.name.localeCompare(b.med.name, 'tr'));
}

export async function setTaken(key, taken, dk = dayKey()) {
  const log = await getMedLog(dk);
  if (taken) log[key] ??= Date.now();
  else delete log[key];
  await set('medlog:' + dk, log);
}

// Önümüzdeki 30 günün doz bildirimleri, aynı dakikadakiler tek kayıtta.
export async function saveMedSchedule(days = 30) {
  const meds = (await getMeds()).filter((m) => m.notify !== false);
  const now = Date.now();
  const groups = new Map();
  for (let i = 0; i < days; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    for (const x of dosesFor(meds, d)) {
      if (x.t <= now) continue;
      if (!groups.has(x.t)) groups.set(x.t, { t: x.t, day: dayKey(d), items: [] });
      groups.get(x.t).items.push({ key: x.key, name: x.med.name, dose: x.med.dose || '' });
    }
  }
  const schedule = [...groups.values()].sort((a, b) => a.t - b.t);
  await set('medSchedule', schedule);
  return schedule;
}
