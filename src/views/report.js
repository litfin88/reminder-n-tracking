import { dayKey, foodTotals, get, getDay, waterGoalFor, waterTotals } from '../store.js';
import { friendlyError, reportComment } from '../ai.js';
import { $, $$, esc, fmtInt, r0, r1, shareText } from '../ui.js';

let range = 7;
const comments = {}; // aralık başına bu oturumdaki AI yorumu

async function computeStats(settings, days) {
  let waterSum = 0;
  let waterDays = 0;
  let goalHit = 0;
  const food = { kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sugar: 0, sodium: 0 };
  let foodDays = 0;
  let kcalOver = 0;
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));

  for (let i = 0; i < days; i++) {
    const d = new Date(from);
    d.setDate(from.getDate() + i);
    const day = await getDay(dayKey(d));
    if (day.water.length) {
      const eff = waterTotals(day, settings.countDrinks).effective;
      waterSum += eff;
      waterDays++;
      if (eff >= (day.goal || waterGoalFor(settings, day))) goalHit++;
    }
    if (day.food.length) {
      const t = foodTotals(day);
      for (const k in food) food[k] += t[k];
      foodDays++;
      if (t.kcal > settings.goals.kcal * 1.1) kcalOver++;
    }
  }
  const avg = (v, n) => (n ? v / n : 0);
  const todos = ((await get('todos')) || []).filter((t) => t.done && t.doneAt >= from.getTime());
  const weights = ((await get('weights')) || []).filter((w) => w.d >= dayKey(from));
  const weightChange = weights.length >= 2 ? weights[weights.length - 1].kg - weights[0].kg : null;

  return {
    days,
    water: { avgMl: r0(avg(waterSum, waterDays)), goalMl: settings.waterGoal, goalHitDays: goalHit, loggedDays: waterDays },
    food: {
      loggedDays: foodDays,
      avgKcal: r0(avg(food.kcal, foodDays)),
      goalKcal: settings.goals.kcal,
      daysOver10pct: kcalOver,
      avgProtein: r0(avg(food.p, foodDays)),
      goalProtein: settings.goals.p,
      avgCarbs: r0(avg(food.c, foodDays)),
      avgFat: r0(avg(food.f, foodDays)),
      avgFiber: r0(avg(food.fiber, foodDays)),
      avgSugar: r0(avg(food.sugar, foodDays)),
      avgSodiumMg: r0(avg(food.sodium, foodDays)),
    },
    todosCompleted: todos.length,
    weightChangeKg: weightChange === null ? null : Math.round(weightChange * 10) / 10,
    goal: settings.profile.goal,
  };
}

function statsText(s) {
  const lines = [
    `Track&Tie raporu · ${s.days === 1 ? 'Bugün' : `Son ${s.days} gün`}`,
    `Su: ortalama ${(s.water.avgMl / 1000).toFixed(1)} L/gün, hedef ${s.water.goalHitDays}/${s.days} gün tuttu`,
  ];
  if (s.food.loggedDays)
    lines.push(
      `Kalori: ortalama ${s.food.avgKcal} kcal (hedef ${s.food.goalKcal})`,
      `Makro: P ${s.food.avgProtein} g · K ${s.food.avgCarbs} g · Y ${s.food.avgFat} g · Lif ${s.food.avgFiber} g`,
    );
  lines.push(`Tamamlanan görev: ${s.todosCompleted}`);
  if (s.weightChangeKg !== null) lines.push(`Kilo değişimi: ${s.weightChangeKg > 0 ? '+' : ''}${s.weightChangeKg} kg`);
  return lines.join('\n');
}

export async function render(ctx) {
  const { settings } = ctx;
  const s = await computeStats(settings, range);
  const hasKey = !!(await get('apiKey'));
  const comment = comments[range];

  $('#view').innerHTML = `
    <header class="awning"><h1>Rapor</h1><p>${range === 1 ? 'Bugün' : `Son ${range} gün`}</p></header>
    <div class="seg" role="tablist">
      ${[1, 7, 30].map((n) => `<button data-r="${n}" class="${range === n ? 'on' : ''}">${n === 1 ? 'Bugün' : `${n} gün`}</button>`).join('')}
    </div>
    <section class="stats tags">
      <div><small>Ortalama su</small><strong>${r1(s.water.avgMl / 1000)} L</strong><small>hedef ${r1(s.water.goalMl / 1000)} L</small></div>
      <div><small>Su hedefi</small><strong>${s.water.goalHitDays}/${s.days}</strong><small>gün tuttu</small></div>
      <div><small>Ortalama kalori</small><strong>${s.food.loggedDays ? fmtInt(s.food.avgKcal) : '—'}</strong><small>hedef ${fmtInt(s.food.goalKcal)}</small></div>
      <div><small>Protein</small><strong>${s.food.loggedDays ? s.food.avgProtein + ' g' : '—'}</strong><small>hedef ${s.food.goalProtein} g</small></div>
      <div><small>Karb · Yağ</small><strong>${s.food.loggedDays ? `${s.food.avgCarbs} · ${s.food.avgFat}` : '—'}</strong><small>g/gün</small></div>
      <div><small>Görevler</small><strong>${s.todosCompleted}</strong><small>tamamlandı</small></div>
      ${s.weightChangeKg !== null ? `<div><small>Kilo</small><strong>${s.weightChangeKg > 0 ? '+' : ''}${r1(s.weightChangeKg)} kg</strong><small>değişim</small></div>` : ''}
    </section>

    <section class="panel">
      <h2>Değerlendirme</h2>
      <div id="comment">${
        comment
          ? comment
              .split(/\n\s*\n/)
              .map((p) => `<p>${esc(p)}</p>`)
              .join('')
          : `<p class="muted">${hasKey ? 'Kısa bir AI değerlendirmesi oluşturabilirsin (2-3 paragraf).' : 'AI değerlendirmesi için Ayarlar\'dan API key ekle.'}</p>`
      }</div>
      <div class="row">
        ${hasKey ? `<button class="btn ghost" id="gen">${comment ? 'Yenile' : 'Değerlendir'}</button>` : ''}
        <button class="btn" id="share">Paylaş</button>
      </div>
    </section>`;

  $$('[data-r]').forEach((b) =>
    b.addEventListener('click', () => {
      range = Number(b.dataset.r);
      render(ctx);
    }),
  );

  $('#gen')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    $('#comment').innerHTML = '<p class="muted"><span class="spinner" aria-hidden="true"></span> Yazılıyor…</p>';
    try {
      comments[range] = (await reportComment({ model: settings.model, stats: s })).trim();
      render(ctx);
    } catch (err) {
      $('#comment').innerHTML = `<p class="warn">${esc(friendlyError(err))}</p>`;
      e.target.disabled = false;
    }
  });

  $('#share').addEventListener('click', () =>
    shareText('Track&Tie raporu', statsText(s) + (comment ? '\n\n' + comment : '')),
  );
}
