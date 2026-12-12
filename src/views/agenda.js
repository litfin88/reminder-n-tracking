import { get, set, uid } from '../store.js';
import { nextPrayer, timesFor } from '../prayer.js';
import { icon } from '../icons.js';
import { $, $$, esc, fmtTime } from '../ui.js';

let filter = 'active';

function countdown(ms) {
  const m = Math.max(0, Math.round(ms / 60e3));
  const h = Math.floor(m / 60);
  return h ? `${h} sa ${m % 60} dk` : `${m} dk`;
}

function prayerCard(settings) {
  const p = settings.prayer;
  if (!p.enabled || !p.city) {
    return `<a href="#/settings" class="strip-quiet">${icon('mosque')}<span>Ezan vakitleri ve bildirimleri için şehrini seç</span>${icon('chevron')}</a>`;
  }
  const now = Date.now();
  const times = timesFor(p.city);
  const next = nextPrayer(p.city, now);
  return `<section class="panel">
    <div class="panel-head"><h2>${esc(p.city.name.split(',')[0])}</h2><span class="pill-next">${esc(next.label)} · ${countdown(next.t - now)} sonra</span></div>
    <div class="prayer-grid">
      ${times
        .map(
          (x) => `<div class="prayer ${x.key === next.key && x.t === next.t ? 'next' : ''} ${x.t < now ? 'past' : ''}">
            <small>${x.label}</small><b class="num-t">${fmtTime(x.t)}</b></div>`,
        )
        .join('')}
    </div>
  </section>`;
}

function dueLabel(t) {
  if (!t.dueAt) return '';
  const d = new Date(t.dueAt);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  const sameDay = (a, b) => a.toDateString() === b.toDateString();
  const day = sameDay(d, today) ? 'Bugün' : sameDay(d, tomorrow) ? 'Yarın' : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
  const late = !t.done && t.dueAt < Date.now();
  return `<small class="block num-t ${late ? 'late' : 'muted'}">${day} ${fmtTime(t.dueAt)}${late ? ' · gecikti' : ''}</small>`;
}

export async function render(ctx) {
  const { settings } = ctx;
  const todos = (await get('todos')) || [];
  const list = todos
    .filter((t) => (filter === 'active' ? !t.done : t.done))
    .sort((a, b) =>
      filter === 'done' ? b.doneAt - a.doneAt : (a.dueAt || Infinity) - (b.dueAt || Infinity) || a.createdAt - b.createdAt,
    );
  const doneCount = todos.filter((t) => t.done).length;

  $('#view').innerHTML = `
    <header class="awning"><h1>Ajanda</h1><p>${new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}</p></header>
    ${prayerCard(settings)}
    <section class="panel">
      <form id="todo-form" class="todo-form">
        <div class="inline-form"><input name="text" placeholder="Yeni görev" autocomplete="off" required maxlength="200" aria-label="Görev"><button class="btn">Ekle</button></div>
        <label class="due">${icon('bell')}<span>Hatırlat</span><input type="datetime-local" name="due" aria-label="Hatırlatma zamanı"></label>
      </form>
    </section>
    <div class="seg" role="tablist">
      <button data-f="active" class="${filter === 'active' ? 'on' : ''}">Aktif (${todos.length - doneCount})</button>
      <button data-f="done" class="${filter === 'done' ? 'on' : ''}">Tamamlanan (${doneCount})</button>
    </div>
    <section class="panel"><ul class="rows todo-list">
      ${
        list
          .map(
            (t) => `<li class="${t.done ? 'is-done' : ''}">
              <label class="check-row"><input type="checkbox" data-toggle="${t.id}" ${t.done ? 'checked' : ''}>
              <span class="grow">${esc(t.text)}${dueLabel(t)}</span></label>
              <button class="icon-btn" data-del="${t.id}" aria-label="${esc(t.text)} görevini sil">${icon('x')}</button>
            </li>`,
          )
          .join('') || `<li class="muted">${filter === 'active' ? 'Yapılacak bir şey yok.' : 'Henüz tamamlanan yok.'}</li>`
      }
    </ul></section>
    ${filter === 'done' && doneCount ? '<button class="btn ghost wide" id="clear-done">Tamamlananları temizle</button>' : ''}`;

  const save = async (next) => {
    await set('todos', next);
    ctx.afterTodoChange();
  };

  $('#todo-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const text = fd.get('text').trim();
    if (!text) return;
    const due = fd.get('due');
    const dueAt = due ? new Date(due).getTime() : null;
    if (dueAt && Notification?.permission !== 'granted') await Notification.requestPermission?.();
    await save([...todos, { id: uid(), text, done: false, createdAt: Date.now(), dueAt, notified: false }]);
  });

  $$('[data-f]').forEach((b) =>
    b.addEventListener('click', () => {
      filter = b.dataset.f;
      render(ctx);
    }),
  );
  $$('[data-toggle]').forEach((c) =>
    c.addEventListener('change', () =>
      save(todos.map((t) => (t.id === c.dataset.toggle ? { ...t, done: c.checked, doneAt: c.checked ? Date.now() : null } : t))),
    ),
  );
  $$('[data-del]').forEach((b) => b.addEventListener('click', () => save(todos.filter((t) => t.id !== b.dataset.del))));
  $('#clear-done')?.addEventListener('click', () => save(todos.filter((t) => !t.done)));
}
