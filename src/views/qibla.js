import { get, set } from '../store.js';
import { fromGeolocation } from '../prayer.js';
import { icon } from '../icons.js';
import { $, esc, fmtInt, toast } from '../ui.js';

const KAABA = { lat: 21.422487, lon: 39.826206 };
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

// Büyük daire üzerinde, gerçek kuzeyden saat yönünde kıble açısı.
export function qiblaBearing({ lat, lon }) {
  const φ1 = rad(lat);
  const φ2 = rad(KAABA.lat);
  const Δλ = rad(KAABA.lon - lon);
  const θ = Math.atan2(Math.sin(Δλ) * Math.cos(φ2), Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ));
  return (deg(θ) + 360) % 360;
}

function distanceKm({ lat, lon }) {
  const a = Math.sin(rad(KAABA.lat - lat) / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(KAABA.lat)) * Math.sin(rad(KAABA.lon - lon) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ---- Pusula durumu: ekran yeniden çizilse de dinleyici tek kalır ----
const state = { on: false, heading: null, bearing: null, aligned: false, gotData: false, evt: null };
const diff = (a, b) => ((a - b + 540) % 360) - 180; // a'dan b'ye en kısa fark, -180..180

function onOrientation(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;
  else if (e.absolute && typeof e.alpha === 'number') h = 360 - e.alpha;
  if (h === null) return;
  h = (h + (screen.orientation?.angle || 0) + 360) % 360;
  state.gotData = true;
  // Titremeyi azaltmak için yumuşatma (0/360 geçişini dikkate alarak)
  state.heading = state.heading === null ? h : (state.heading + diff(h, state.heading) * 0.2 + 360) % 360;
  paint();
}

function paint() {
  const dial = $('#dial');
  if (!dial || state.heading === null || state.bearing === null) return;
  dial.style.transform = `rotate(${-state.heading}deg)`;
  const off = diff(state.bearing, state.heading);
  const aligned = Math.abs(off) <= 4;
  if (aligned && !state.aligned) navigator.vibrate?.(30);
  state.aligned = aligned;
  $('#compass')?.classList.toggle('is-aligned', aligned);
  const status = $('#compass-status');
  if (status) {
    status.textContent = aligned ? 'Kıble yönündesin' : off > 0 ? `${Math.round(off)}° sağa dön` : `${Math.round(-off)}° sola dön`;
  }
  const hd = $('#heading');
  if (hd) hd.textContent = `${Math.round(state.heading)}°`;
}

async function start() {
  const DOE = window.DeviceOrientationEvent;
  if (!DOE) throw new Error('Bu cihazda pusula yok.');
  if (typeof DOE.requestPermission === 'function') {
    // iOS: izin yalnızca dokunuşla istenebilir
    if ((await DOE.requestPermission()) !== 'granted') throw new Error('Hareket ve yön izni verilmedi.');
  }
  state.evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  window.addEventListener(state.evt, onOrientation);
  state.on = true;
  setTimeout(() => {
    if (state.on && !state.gotData) {
      const s = $('#compass-status');
      if (s) s.textContent = 'Pusula verisi gelmiyor. Bu cihazda yön sensörü olmayabilir.';
    }
  }, 2500);
}

export function leave() {
  if (state.evt) window.removeEventListener(state.evt, onOrientation);
  Object.assign(state, { on: false, heading: null, aligned: false, gotData: false, evt: null });
}

function dialSvg(bearing) {
  const ticks = [];
  for (let a = 0; a < 360; a += 15) {
    const major = a % 90 === 0;
    ticks.push(`<line x1="100" y1="${major ? 12 : 14}" x2="100" y2="${major ? 24 : 20}" transform="rotate(${a} 100 100)" class="${major ? 'd-major' : 'd-minor'}"/>`);
  }
  const labels = [
    ['K', 0],
    ['D', 90],
    ['G', 180],
    ['B', 270],
  ]
    .map(([l, a]) => {
      const x = 100 + 64 * Math.sin(rad(a));
      const y = 100 - 64 * Math.cos(rad(a)) + 6;
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" class="d-label ${l === 'K' ? 'd-north' : ''}">${l}</text>`;
    })
    .join('');
  return `<svg viewBox="0 0 200 200" class="dial" id="dial" aria-hidden="true">
    <circle cx="100" cy="100" r="92" class="d-ring"/>
    ${ticks.join('')}${labels}
    <g transform="rotate(${bearing.toFixed(1)} 100 100)">
      <line x1="100" y1="100" x2="100" y2="40" class="d-qline"/>
      <g transform="translate(100 30)"><rect x="-9" y="-9" width="18" height="18" rx="1.5" class="d-kaaba"/><line x1="-9" x2="9" y1="-3.5" y2="-3.5" class="d-band"/></g>
    </g>
    <circle cx="100" cy="100" r="5" class="d-hub"/>
  </svg>`;
}

export async function render(ctx) {
  const saved = await get('qiblaLoc');
  const loc = saved || ctx.settings.prayer.city;
  const hasSensor = 'DeviceOrientationEvent' in window && matchMedia('(pointer: coarse)').matches;

  if (!loc) {
    $('#view').innerHTML = `
      <header class="awning"><h1>Kıble</h1><p>Önce konum gerekli</p></header>
      <section class="panel">
        <p>Kıble açısını hesaplamak için konumunu kullan ya da Ayarlar'da ezan vakitleri için şehir seç.</p>
        <button class="btn wide" id="geo">${icon('pin')} Konumumu kullan</button>
      </section>`;
    bindGeo(ctx);
    return;
  }

  const bearing = qiblaBearing(loc);
  state.bearing = bearing;

  $('#view').innerHTML = `
    <header class="awning"><h1>Kıble</h1><p>${esc(loc.name.split(',')[0])}${saved ? '' : ' · ezan şehri'}</p></header>

    <section class="tags">
      <div class="tag tag-wide compass ${state.aligned ? 'is-aligned' : ''}" id="compass">
        <span class="tag-label">Pusula${state.on ? ` · <span class="num-t" id="heading"></span>` : ''}</span>
        <div class="dial-wrap">
          <svg viewBox="0 0 24 14" class="pointer" aria-hidden="true"><path d="M12 14 2 0h20z"/></svg>
          ${dialSvg(bearing)}
        </div>
        <p class="compass-status" id="compass-status" role="status">${
          state.on
            ? 'Telefonu düz tut ve yavaşça dön'
            : hasSensor
              ? 'Pusulayı başlat, sonra telefonu düz tutup dön'
              : 'Telefonun üstü kuzeyi gösterirken, küp kıbleyi gösterir'
        }</p>
      </div>
      <div class="tag">
        <span class="tag-label">Kıble açısı</span>
        <span class="tag-num n2">${Math.round(bearing)}°</span>
        <span class="tag-sub">kuzeyden, saat yönünde</span>
      </div>
      <div class="tag">
        <span class="tag-label">Kâbe'ye</span>
        <span class="tag-num n2">${fmtInt(distanceKm(loc))}</span>
        <span class="tag-sub">km</span>
      </div>
    </section>

    <div class="btn-row">
      ${hasSensor && !state.on ? `<button class="btn" id="start">${icon('compass')} Pusulayı başlat</button>` : ''}
      <button class="btn ghost ${hasSensor && !state.on ? '' : 'span2'}" id="geo">${icon('pin')} Konumumu kullan</button>
    </div>
    <p class="hint">Metal eşyalardan, mıknatıslardan ve kılıflardaki mıknatıstan uzak tut. Pusula birkaç derece sapabilir; sapıyorsa telefonu havada 8 çizerek kalibre et.</p>`;

  paint();
  bindGeo(ctx);
  $('#start')?.addEventListener('click', async () => {
    try {
      await start();
      render(ctx);
    } catch (err) {
      toast(err.message);
    }
  });
}

function bindGeo(ctx) {
  $('#geo').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      await set('qiblaLoc', await fromGeolocation());
      toast('Konum güncellendi');
    } catch (err) {
      toast(err.message);
    }
    render(ctx);
  });
}
