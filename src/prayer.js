// Ezan vakitleri: cihazda, Diyanet (Turkey) parametreleriyle hesaplanır. İnternet gerekmez.
// Resmî Diyanet takviminden ±1-3 dk sapabilir.
import { CalculationMethod, Coordinates, PrayerTimes } from 'adhan';
import { set } from './store.js';

export const PRAYERS = [
  { key: 'fajr', label: 'İmsak' },
  { key: 'sunrise', label: 'Güneş' },
  { key: 'dhuhr', label: 'Öğle' },
  { key: 'asr', label: 'İkindi' },
  { key: 'maghrib', label: 'Akşam' },
  { key: 'isha', label: 'Yatsı' },
];

export function timesFor(city, date = new Date()) {
  const pt = new PrayerTimes(new Coordinates(city.lat, city.lon), date, CalculationMethod.Turkey());
  return PRAYERS.map((p) => ({ ...p, t: pt[p.key].getTime() }));
}

export function nextPrayer(city, now = Date.now()) {
  const today = timesFor(city).find((p) => p.t > now);
  if (today) return today;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return timesFor(city, tomorrow)[0];
}

// Önümüzdeki günler için bildirim listesi. Service worker ve push sunucusu bunu kullanır,
// böylece uygulama birkaç gün açılmasa da bildirimler devam eder.
export function buildSchedule(prayerSettings, days = 30) {
  const { city, enabled, notify, offset } = prayerSettings;
  if (!enabled || !city) return [];
  const now = Date.now();
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    for (const p of timesFor(city, d)) {
      if (!notify.includes(p.key)) continue;
      const t = p.t - offset * 60e3;
      if (t > now) out.push({ t, key: p.key, label: p.label, at: p.t });
    }
  }
  return out;
}

export async function saveSchedule(prayerSettings) {
  const schedule = buildSchedule(prayerSettings);
  await set('prayerSchedule', schedule);
  return schedule;
}

export async function searchCity(q) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=6&language=tr&format=json&name=${encodeURIComponent(q)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Şehir araması başarısız.');
  const data = await res.json();
  return (data.results || []).map((r) => ({
    name: [r.name, r.admin1?.replace(/ İli$/, ''), r.country_code].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

export function fromGeolocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Konum desteklenmiyor.'));
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          name: 'Konumum',
          lat: +pos.coords.latitude.toFixed(4),
          lon: +pos.coords.longitude.toFixed(4),
        }),
      () => reject(new Error('Konum izni verilmedi.')),
      { timeout: 15000 },
    );
  });
}
