import { dayKey, getDay, saveDay, sipPlan, uid, waterGoalFor, waterTotals } from '../store.js';
import { nextReminder } from '../notify.js';
import { icon } from '../icons.js';
import { $, $$, esc, fmtInt, fmtL, fmtTime, litres, meter, openDialog, reprice, toast, vesselSvg } from '../ui.js';

let lastWater = null;

const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

async function history(settings, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const day = await getDay(dayKey(d));
    const goal = day.goal || waterGoalFor(settings, day);
    out.push({ date: d, eff: waterTotals(day, settings.countDrinks).effective, goal, hasData: day.water.length > 0 });
  }
  return out;
}

async function streak(settings) {
  let count = 0;
  for (let i = 0; i < 120; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const day = await getDay(dayKey(d));
    const ok = waterTotals(day, settings.countDrinks).effective >= (day.goal || waterGoalFor(settings, day));
    if (ok) count++;
    else if (i > 0) break; // bugün henüz tamamlanmadıysa seriyi bozmaz
  }
  return count;
}

function chart(hist) {
  const w = 320;
  const h = 140;
  const max = Math.max(...hist.map((x) => Math.max(x.eff, x.goal)), 1);
  const bw = w / hist.length;
  const y = (v) => h - 20 - (v / max) * (h - 34);
  const bars = hist
    .map((x, i) => {
      const top = y(x.eff);
      const ok = x.eff >= x.goal;
      return `<rect x="${i * bw + 8}" y="${top}" width="${bw - 16}" height="${h - 20 - top}" rx="4" class="${ok ? 'c-ok' : 'c-bar'}"/>
        <line x1="${i * bw + 4}" x2="${(i + 1) * bw - 4}" y1="${y(x.goal)}" y2="${y(x.goal)}" class="c-goal"/>
        <text x="${i * bw + bw / 2}" y="${h - 5}" text-anchor="middle" class="c-label">${DAY_NAMES[x.date.getDay()]}</text>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Son 7 gün su grafiği">${bars}</svg>`;
}

export async function render(ctx) {
  const { settings } = ctx;
  const day = await getDay();
  const goal = waterGoalFor(settings, day);
  const t = waterTotals(day, settings.countDrinks);
  const [hist, st] = await Promise.all([history(settings, 7), streak(settings)]);
  const next = nextReminder(settings, day);
  const reached = t.effective >= goal;

  let reminderLine = '';
  if (!settings.reminders.enabled) reminderLine = 'Hatırlatmalar kapalı';
  else if (settings.push.enabled) reminderLine = `Hatırlatmalar açık · her ${settings.reminders.interval} dk`;
  else if (next) reminderLine = `Sonraki hatırlatma ${fmtTime(next)}`;
  else if (reached) reminderLine = 'Bugünkü hedef tamam, hatırlatma yok';
  else reminderLine = 'Bugün için başka hatırlatma yok';

  const left = Math.max(0, goal - t.effective);
  $('#view').innerHTML = `
    <header class="awning">
      <h1>Su</h1>
      <p>${reminderLine}</p>
    </header>

    <section class="tags">
      <div class="tag tag-wide" id="water-tag">
        <span class="tag-label">Bugün${st > 1 ? ` · ${icon('flame', 'ic-inline')} ${st} gün üst üste hedef` : ''}</span>
        <span class="tag-num n1"><span id="water-num">${litres(t.effective)}</span><span class="tag-unit"> / ${litres(goal)} L</span></span>
        ${meter(t.effective, goal)}
        <span class="tag-sub">${reached ? 'Bugünkü hedef tamam' : `Kalan <b class="num-t">${fmtInt(left)} ml</b> · şimdi <b class="num-t">${fmtInt(sipPlan(settings, day).sip)} ml</b> iç`}</span>
      </div>
      <div class="tag">
        <span class="tag-label">Saf su</span>
        <span class="tag-num n3">${litres(t.pure)}<span class="tag-unit"> L</span></span>
      </div>
      <div class="tag">
        <span class="tag-label">Diğer içecek</span>
        <span class="tag-num n3">${litres(t.other)}<span class="tag-unit"> L</span></span>
        ${settings.countDrinks ? '' : '<span class="tag-sub">hedefe sayılmıyor</span>'}
      </div>
    </section>

    <section class="vessels">
      ${settings.waterPresets
        .map(
          (p) => `<button class="vessel-btn" data-preset="${p.id}" aria-label="${esc(p.label)} ${p.ml} ml ekle">
            ${vesselSvg(p.shape)}<span>${esc(p.label)}</span><b>${p.ml}</b></button>`,
        )
        .join('')}
    </section>
    <div class="btn-row">
      <button class="btn ghost" id="custom">${icon('pencil')} Özel miktar</button>
      <button class="btn ghost ${day.bonus ? 'is-on' : ''}" id="bonus" aria-label="Spor ya da sıcak gün: bugünkü hedefe 500 ml ekle" aria-pressed="${!!day.bonus}">${icon('run')} ${day.bonus ? '+500 ml açık' : 'Spor günü'}</button>
    </div>

    <h2 class="section-h">Diğer içecekler</h2>
    <div class="drink-row">
      ${settings.drinkPresets
        .map(
          (d) => `<button class="drink-tag" data-drink="${d.id}"><span>${esc(d.label)}</span><b class="num-t">${d.ml} ml</b>${
            d.kcal ? `<small>${d.kcal} kcal</small>` : `<small>%${Math.round(d.factor * 100)} su</small>`
          }</button>`,
        )
        .join('')}
    </div>

    <section class="panel">
      <div class="panel-head"><h2>Son 7 gün</h2><span class="muted small">çizgi: hedef</span></div>
      ${chart(hist)}
    </section>

    <section class="panel">
      <div class="panel-head"><h2>Bugünkü kayıtlar</h2></div>
      ${
        day.water.length
          ? `<ul class="rows">${[...day.water]
              .reverse()
              .map(
                (w) => `<li><span class="num-t muted">${fmtTime(w.t)}</span><span class="grow">${esc(w.label)}</span>
                  <span class="num-t">${w.ml} ml${w.kind !== 'water' ? ` <small class="muted">≈${Math.round(w.ml * w.factor)}</small>` : ''}</span>
                  <button class="icon-btn" data-del="${w.id}" aria-label="${esc(w.label)} kaydını sil">${icon('x')}</button></li>`,
              )
              .join('')}</ul>`
          : '<p class="muted">Henüz kayıt yok. Yukarıdaki kaplardan birine dokun.</p>'
      }
    </section>`;

  if (lastWater !== null) reprice($('#water-tag'), $('#water-num'), lastWater, t.effective, litres);
  lastWater = t.effective;

  const add = (entry, food) => addWater(ctx, entry, food);

  $$('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => {
      const p = settings.waterPresets.find((x) => x.id === b.dataset.preset);
      add({ ml: p.ml, label: p.label, kind: 'water', factor: 1 });
    }),
  );

  $$('[data-drink]').forEach((b) =>
    b.addEventListener('click', () => {
      const d = settings.drinkPresets.find((x) => x.id === b.dataset.drink);
      const food =
        settings.drinkCaloriesToFood && d.kcal > 0
          ? { name: d.label, kcal: d.kcal, p: d.p, c: d.c, f: d.f, sugar: d.c, source: 'drink' }
          : null;
      add({ ml: d.ml, label: d.label, kind: 'drink', factor: settings.countDrinks ? d.factor : 0 }, food);
    }),
  );

  $('#custom').addEventListener('click', () =>
    openDialog(
      `<h2>Özel miktar</h2>
       <label>Miktar (ml)<input name="ml" type="number" inputmode="numeric" min="10" max="5000" step="10" required autofocus></label>
       <div class="row"><button value="cancel" class="btn ghost">Vazgeç</button><button class="btn">Ekle</button></div>`,
      {
        onSubmit: (fd) => {
          const ml = Number(fd.get('ml'));
          if (ml > 0) add({ ml, label: 'Su', kind: 'water', factor: 1 });
        },
      },
    ),
  );

  $('#bonus').addEventListener('click', async () => {
    const d = await getDay();
    d.bonus = d.bonus ? 0 : 500;
    d.goal = waterGoalFor(settings, d);
    await saveDay(d);
    ctx.afterWaterChange();
  });

  $$('[data-del]').forEach((b) =>
    b.addEventListener('click', async () => {
      const d = await getDay();
      const id = b.dataset.del;
      d.water = d.water.filter((w) => w.id !== id);
      d.food = d.food.filter((f) => f.linked !== id);
      await saveDay(d);
      ctx.afterWaterChange();
    }),
  );
}

async function addWater(ctx, entry, food) {
  const { settings } = ctx;
  const d = await getDay();
  const before = waterTotals(d, settings.countDrinks).effective;
  const id = uid();
  const t = Date.now();
  d.water.push({ id, t, ...entry });
  if (food) d.food.push({ id: uid(), t, linked: id, ...food });
  d.goal = waterGoalFor(settings, d);
  await saveDay(d);

  const after = waterTotals(d, settings.countDrinks).effective;
  const goal = d.goal;
  navigator.vibrate?.(15);
  if (before < goal && after >= goal) toast('Günlük hedef tamam');
  else
    toast(`+${entry.ml} ml ${entry.label}`, {
      label: 'Geri al',
      run: async () => {
        const x = await getDay();
        x.water = x.water.filter((w) => w.id !== id);
        x.food = x.food.filter((f) => f.linked !== id);
        await saveDay(x);
        ctx.afterWaterChange();
      },
    });
  ctx.afterWaterChange();
}
