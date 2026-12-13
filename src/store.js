// Tüm veriler cihazda IndexedDB'de tutulur. Service worker da aynı veritabanını okur
// (bildirimde içilen miktarı göstermek, bildirimden su eklemek için).

const DB_NAME = 'trackntie';
const STORE = 'kv';
let dbPromise;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const t = d.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => resolve(req?.result);
        t.onerror = () => reject(t.error);
      }),
  );
}

export const get = (key) => tx('readonly', (s) => s.get(key));
export const set = (key, value) => tx('readwrite', (s) => s.put(value, key));
export const del = (key) => tx('readwrite', (s) => s.delete(key));
export const clearAll = () => tx('readwrite', (s) => s.clear());

export async function allEntries() {
  const d = await db();
  return new Promise((resolve, reject) => {
    const out = {};
    const req = d.transaction(STORE).objectStore(STORE).openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve(out);
      out[c.key] = c.value;
      c.continue();
    };
    req.onerror = () => reject(req.error);
  });
}

// ---- Tarih yardımcıları (yerel saat) ----
export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function atTime(hhmm, base = new Date()) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---- Varsayılanlar ----
export const DEFAULT_SETTINGS = {
  waterGoal: 2500,
  autoWaterGoal: true, // kilo × 33 ml
  countDrinks: true,
  drinkCaloriesToFood: true,
  reminders: { enabled: false, start: '09:00', end: '22:00', interval: 90 },
  push: { enabled: false, url: '', invite: '', id: null },
  goals: { kcal: 2000, p: 120, c: 220, f: 65, fiber: 28, sugar: 50, sodium: 2000 },
  profile: { sex: 'm', age: null, height: null, weight: null, activity: 1.375, goal: 'maintain', rate: 0.5, targetWeight: null },
  prayer: { enabled: false, city: null, notify: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'], offset: 0 },
  model: 'claude-haiku-5-5',
  waterPresets: [
    { id: 'glass', label: 'Bardak', ml: 200, shape: 'glass' },
    { id: 'mug', label: 'Kupa', ml: 300, shape: 'mug' },
    { id: 'pet', label: 'Pet şişe', ml: 500, shape: 'bottle' },
    { id: 'bigpet', label: 'Büyük pet', ml: 1500, shape: 'bigbottle' },
  ],
  // factor: içeceğin ne kadarının su ihtiyacına sayılacağı (muhafazakâr değerler)
  drinkPresets: [
    { id: 'tea', label: 'Çay', emoji: '🍵', ml: 100, factor: 0.9, kcal: 0, p: 0, c: 0, f: 0 },
    { id: 'tcoffee', label: 'Türk kahvesi', emoji: '☕', ml: 70, factor: 0.8, kcal: 5, p: 0.2, c: 0.8, f: 0.1 },
    { id: 'coffee', label: 'Filtre kahve', emoji: '☕', ml: 250, factor: 0.9, kcal: 5, p: 0.3, c: 0, f: 0 },
    { id: 'soda', label: 'Maden suyu', emoji: '🫧', ml: 200, factor: 1, kcal: 0, p: 0, c: 0, f: 0 },
    { id: 'ayran', label: 'Ayran', emoji: '🥛', ml: 250, factor: 1, kcal: 88, p: 4.3, c: 6, f: 4.5 },
    { id: 'milk', label: 'Süt', emoji: '🥛', ml: 200, factor: 1, kcal: 122, p: 6.4, c: 9.6, f: 6.6 },
    { id: 'juice', label: 'Meyve suyu', emoji: '🧃', ml: 200, factor: 0.9, kcal: 90, p: 1, c: 21, f: 0.2 },
    { id: 'cola', label: 'Kola', emoji: '🥤', ml: 330, factor: 0.9, kcal: 139, p: 0, c: 35, f: 0 },
  ],
};

export async function getSettings() {
  const s = (await get('settings')) || {};
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    reminders: { ...DEFAULT_SETTINGS.reminders, ...s.reminders },
    push: { ...DEFAULT_SETTINGS.push, ...s.push },
    goals: { ...DEFAULT_SETTINGS.goals, ...s.goals },
    profile: { ...DEFAULT_SETTINGS.profile, ...s.profile },
    prayer: { ...DEFAULT_SETTINGS.prayer, ...s.prayer },
  };
}
export const saveSettings = (s) => set('settings', s);

export async function getDay(key = dayKey()) {
  const d = (await get('day:' + key)) || {};
  return { water: d.water || [], food: d.food || [], bonus: d.bonus || 0, goal: d.goal };
}

// Günün su hedefi: temel hedef + spor/sıcak gün bonusu.
export const waterGoalFor = (settings, day) => settings.waterGoal + (day.bonus || 0);
export const saveDay = (day, key = dayKey()) => set('day:' + key, day);

// effective: hedefe sayılan miktar. countDrinks kapalıysa sadece saf su sayılır.
export function waterTotals(day, countDrinks = true) {
  let pure = 0;
  let other = 0;
  for (const w of day.water) {
    if (w.kind === 'water') pure += w.ml;
    else other += Math.round(w.ml * (w.factor ?? 1));
  }
  return { pure, other, effective: pure + (countDrinks ? other : 0) };
}

export function foodTotals(day) {
  const t = { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sugar: 0, sodium: 0 };
  for (const x of day.food) for (const k in t) t[k] += x[k] || 0;
  return t;
}

// Şimdi ne kadar içmeli: kalan miktar, hatırlatma penceresinin geri kalanındaki hatırlatmalara bölünür.
// Tek seferde 150–500 ml arası önerilir (50'ye yuvarlı); kalan daha azsa kalan kadar.
export function sipPlan(settings, day, now = Date.now()) {
  const goal = waterGoalFor(settings, day);
  const left = Math.max(0, goal - waterTotals(day, settings.countDrinks).effective);
  if (!left) return { left: 0, sip: 0, slots: 0 };
  const r = settings.reminders;
  const from = Math.max(now, atTime(r.start));
  const slots = Math.max(1, Math.floor((atTime(r.end) - from) / (r.interval * 60e3)) + 1);
  const sip = Math.min(left, 500, Math.max(150, Math.ceil(left / slots / 50) * 50));
  return { left, sip, slots };
}

// "1,5 bardak" gibi: önerilen miktarı ilk hazır kap cinsinden söyler (yarımlara yuvarlı).
export function inVessels(ml, preset) {
  if (!preset?.ml) return '';
  const n = Math.round((ml / preset.ml) * 2) / 2;
  if (n < 0.5) return '';
  return `${String(n).replace('.', ',')} ${preset.label.toLocaleLowerCase('tr')}`;
}
