import { foodTotals, get, getDay, saveDay, set, sipPlan, uid, waterGoalFor, waterTotals } from '../store.js';
import { dosesFor, getMedLog, getMeds } from '../meds.js';
import { bindDoseRows, doseRows } from './meds.js';
import { nextPrayer } from '../prayer.js';
import { nextReminder } from '../notify.js';
import { icon } from '../icons.js';
import { $, $$, esc, fmtInt, fmtTime, litres, meter, reprice, toast, vesselSvg } from '../ui.js';

let lastWater = null; // imza hareketi için önceki değer

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return 'İyi geceler';
  if (h < 12) return 'Günaydın';
  if (h < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

export async function render(ctx) {
  const { settings } = ctx;
  const g = settings.goals;
  const day = await getDay();
  const goal = waterGoalFor(settings, day);
  const w = waterTotals(day, settings.countDrinks);
  const f = foodTotals(day);
  const todos = ((await get('todos')) || []).filter((t) => !t.done).sort((a, b) => (a.dueAt || Infinity) - (b.dueAt || Infinity));
  const prayer = settings.prayer.enabled && settings.prayer.city ? nextPrayer(settings.prayer.city) : null;
  const next = nextReminder(settings, day);
  const date = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
  const left = Math.max(0, goal - w.effective);
  const { sip } = sipPlan(settings, day);
  const doses = dosesFor(await getMeds());
  const medLog = doses.length ? await getMedLog() : {};
  const dosesTaken = doses.filter((x) => medLog[x.key]).length;

  // Limit etiketi: aşılan bir sınır varsa onu, yoksa proteini göster
  const sodiumOver = f.sodium > g.sodium;
  const sugarOver = f.sugar > g.sugar;
  const limitTag = sodiumOver
    ? { label: 'Sodyum', value: fmtInt(f.sodium), sub: `mg · sınır ${fmtInt(g.sodium)}`, over: true }
    : sugarOver
      ? { label: 'Şeker', value: fmtInt(f.sugar), sub: `g · sınır ${fmtInt(g.sugar)}`, over: true }
      : { label: 'Protein', value: fmtInt(f.p), sub: `/ ${fmtInt(g.p)} g`, over: false };

  $('#view').innerHTML = `
    <header class="awning">
      <h1>${greeting()}</h1>
      <p>${date}</p>
    </header>

    <section class="tags">
      <a href="#/water" class="tag tag-wide" id="water-tag">
        <span class="tag-label">Su · bugün</span>
        <span class="tag-num n1"><span id="water-num">${litres(w.effective)}</span><span class="tag-unit"> / ${litres(goal)} L</span></span>
        ${meter(w.effective, goal)}
        <span class="tag-sub">${
          left
            ? `Kalan <b class="num-t">${fmtInt(left)} ml</b> · şimdi <b class="num-t">${fmtInt(sip)} ml</b> iç${next ? ` · sonraki hatırlatma ${fmtTime(next)}` : ''}`
            : 'Bugünkü hedef tamam'
        }</span>
      </a>
      <a href="#/food" class="tag">
        <span class="tag-label">Kalori</span>
        <span class="tag-num n2">${fmtInt(f.kcal)}</span>
        <span class="tag-sub">/ ${fmtInt(g.kcal)} kcal</span>
      </a>
      <a href="#/food" class="tag ${limitTag.over ? 'is-over' : ''}">
        <span class="tag-label">${limitTag.label}</span>
        <span class="tag-num n2">${limitTag.value}</span>
        <span class="tag-sub">${limitTag.sub}</span>
      </a>
    </section>

    <h2 class="section-h">Tek dokunuş</h2>
    <section class="vessels">
      ${settings.waterPresets
        .map(
          (p) => `<button class="vessel-btn" data-quick="${p.id}" aria-label="${esc(p.label)} ${p.ml} ml ekle">
            ${vesselSvg(p.shape)}<span>${esc(p.label)}</span><b>${p.ml}</b></button>`,
        )
        .join('')}
    </section>

    ${
      prayer
        ? `<a href="#/agenda" class="strip-next">${icon('mosque')}<span>${prayer.label} · ${esc(settings.prayer.city.name.split(',')[0])}</span><b>${fmtTime(prayer.t)}</b></a>`
        : `<a href="#/settings" class="strip-quiet">${icon('mosque')}<span>Ezan vakitleri için şehir seç</span>${icon('chevron')}</a>`
    }

    ${
      doses.length
        ? `<section class="panel" id="home-meds"><div class="panel-head"><h2>İlaçlar</h2><a href="#/meds" class="link num-t">${dosesTaken} / ${doses.length}</a></div>${doseRows(doses, medLog)}</section>`
        : ''
    }

    <section class="panel">
      <div class="panel-head"><h2>Yapılacaklar</h2><a href="#/agenda" class="link">Tümü</a></div>
      ${
        todos.length
          ? `<ul class="rows">${todos
              .slice(0, 5)
              .map(
                (t) => `<li><label class="check-row"><input type="checkbox" data-done="${t.id}">
                  <span class="grow">${esc(t.text)}</span>
                  ${t.dueAt ? `<span class="num-t ${t.dueAt < Date.now() ? 'late' : 'muted'}">${fmtTime(t.dueAt)}</span>` : ''}</label></li>`,
              )
              .join('')}</ul>`
          : '<p class="muted">Açık görev yok.</p>'
      }
      <form id="quick-todo" class="inline-form"><input name="text" placeholder="Hızlı görev ekle" autocomplete="off" required aria-label="Görev"><button class="btn" aria-label="Görev ekle">${icon('plus')}</button></form>
    </section>`;

  if (lastWater !== null) reprice($('#water-tag'), $('#water-num'), lastWater, w.effective, litres);
  lastWater = w.effective;

  $$('[data-quick]').forEach((b) =>
    b.addEventListener('click', async () => {
      const p = settings.waterPresets.find((x) => x.id === b.dataset.quick);
      const d = await getDay();
      const id = uid();
      d.water.push({ id, t: Date.now(), ml: p.ml, label: p.label, kind: 'water', factor: 1 });
      d.goal = waterGoalFor(settings, d);
      await saveDay(d);
      navigator.vibrate?.(15);
      toast(`+${p.ml} ml ${p.label}`, {
        label: 'Geri al',
        run: async () => {
          const x = await getDay();
          x.water = x.water.filter((e) => e.id !== id);
          await saveDay(x);
          ctx.afterWaterChange();
        },
      });
      ctx.afterWaterChange();
    }),
  );

  if (doses.length) bindDoseRows($('#home-meds'), ctx);

  $$('[data-done]').forEach((c) =>
    c.addEventListener('change', async () => {
      const all = (await get('todos')) || [];
      await set('todos', all.map((t) => (t.id === c.dataset.done ? { ...t, done: true, doneAt: Date.now() } : t)));
      ctx.afterTodoChange();
    }),
  );

  $('#quick-todo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = new FormData(e.target).get('text').trim();
    if (!text) return;
    const all = (await get('todos')) || [];
    await set('todos', [...all, { id: uid(), text, done: false, createdAt: Date.now(), dueAt: null, notified: false }]);
    ctx.afterTodoChange();
  });
}
