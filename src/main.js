import './styles.css';
import { getSettings } from './store.js';
import { registerPeriodicSync, scheduleAlarms, scheduleLocal, syncPushState, updatePushPrefs } from './notify.js';
import { saveSchedule } from './prayer.js';
import { saveMedSchedule } from './meds.js';
import { $, $$ } from './ui.js';
import { icon } from './icons.js';
import '@fontsource/barlow-condensed/latin-ext-700.css';
import '@fontsource/barlow-condensed/latin-ext-800.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import * as home from './views/home.js';
import * as water from './views/water.js';
import * as food from './views/food.js';
import * as agenda from './views/agenda.js';
import * as report from './views/report.js';
import * as settingsView from './views/settings.js';
import * as more from './views/more.js';
import * as shopping from './views/shopping.js';
import * as meds from './views/meds.js';
import * as qibla from './views/qibla.js';

const routes = { home, water, food, agenda, report, settings: settingsView, more, shopping, meds, qibla };
// Modüller alt barda "Daha" sekmesinin altında görünür
const tabOf = { report: 'more', settings: 'more', shopping: 'more', meds: 'more', qibla: 'more' };
let active = null; // ayrılırken temizlik isteyen ekranlar için (pusula dinleyicisi)

$('.tabbar').innerHTML = [
  ['home', 'home', 'Bugün'],
  ['water', 'drop', 'Su'],
  ['food', 'plate', 'Kalori'],
  ['agenda', 'list', 'Ajanda'],
  ['more', 'more', 'Daha'],
]
  .map(([r, i, l]) => `<a href="#/${r}" data-tab="${r}">${icon(i)}<span>${l}</span></a>`)
  .join('');

const ctx = {
  settings: null,
  reloadSettings: getSettings,
  async refresh() {
    ctx.settings = await getSettings();
    const name = currentRoute();
    if (active && active !== name) routes[active].leave?.();
    active = name;
    $$('.tabbar a').forEach((a) => {
      const on = a.dataset.tab === (tabOf[name] || name);
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    await routes[name].render(ctx);
  },
  async afterWaterChange() {
    await ctx.refresh();
    scheduleLocal(ctx.refresh);
    syncPushState();
  },
  async afterTodoChange() {
    await ctx.refresh();
    scheduleAlarms();
    syncPushState();
  },
  async afterMedChange() {
    await saveMedSchedule();
    await ctx.refresh();
    scheduleAlarms();
    syncPushState();
  },
  async afterSettingsChange(path) {
    ctx.settings = await getSettings();
    if (path.startsWith('prayer') || path === 'import') await saveSchedule(ctx.settings.prayer);
    if (path === 'import') await saveMedSchedule();
    scheduleLocal(ctx.refresh);
    scheduleAlarms();
    registerPeriodicSync();
    if (path.startsWith('reminders')) await updatePushPrefs();
    syncPushState();
  },
};

function currentRoute() {
  const name = location.hash.replace(/^#\/?/, '') || 'home';
  return routes[name] ? name : 'home';
}

window.addEventListener('hashchange', () => {
  ctx.refresh();
  window.scrollTo(0, 0);
});

// Gün değişimi ve arka plandan dönüş
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') boot(false);
});

async function boot(first) {
  ctx.settings = await getSettings();
  if (first || ctx.settings.prayer.enabled) await saveSchedule(ctx.settings.prayer); // 30 günlük listeyi taze tut
  await saveMedSchedule();
  await ctx.refresh();
  scheduleLocal(ctx.refresh);
  scheduleAlarms();
  syncPushState();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => registerPeriodicSync());
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'refresh') ctx.refresh();
  });
}
navigator.storage?.persist?.();
boot(true);
