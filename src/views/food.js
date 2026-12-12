import { dayKey, foodTotals, get, getDay, saveDay, saveSettings, set, uid } from '../store.js';
import { analyzeFood, friendlyError, imageToBase64 } from '../ai.js';
import { ACTIVITY, GOALS, bmiLabel, computePlan, microTips, waterFromWeight } from '../nutrition.js';
import { icon } from '../icons.js';
import { $, $$, bar, esc, fmtInt, fmtTime, meter, openDialog, r0, r1, toast } from '../ui.js';

let tab = 'today';
const CONF = { low: 'düşük', medium: 'orta', high: 'yüksek' };
const FIELDS = [
  ['kcal', 'Kalori (kcal)'],
  ['p', 'Protein (g)'],
  ['c', 'Karbonhidrat (g)'],
  ['f', 'Yağ (g)'],
  ['fiber', 'Lif (g)'],
  ['sugar', 'Şeker (g)'],
  ['sodium', 'Sodyum (mg)'],
];

export async function render(ctx) {
  $('#view').innerHTML = `
    <header class="awning"><h1>Kalori</h1><p>${tab === 'today' ? 'Bugün yediklerin ve hedeflerin' : 'Profil, öneriler ve kilo'}</p></header>
    <div class="seg" role="tablist">
      <button data-t="today" class="${tab === 'today' ? 'on' : ''}">Bugün</button>
      <button data-t="goal" class="${tab === 'goal' ? 'on' : ''}">Hedefim</button>
    </div>
    <div id="food-body"></div>`;
  $$('[data-t]').forEach((b) =>
    b.addEventListener('click', () => {
      tab = b.dataset.t;
      render(ctx);
    }),
  );
  if (tab === 'today') await renderToday(ctx);
  else await renderGoal(ctx);
}

// ---------------- Bugün ----------------
async function renderToday(ctx) {
  const { settings } = ctx;
  const g = settings.goals;
  const day = await getDay();
  const t = foodTotals(day);
  const favs = (await get('favorites')) || [];
  const hasKey = !!(await get('apiKey'));

  $('#food-body').innerHTML = `
    <section class="tags">
      <div class="tag tag-wide ${t.kcal > g.kcal ? 'is-over' : ''}">
        <span class="tag-label">Kalori · bugün</span>
        <span class="tag-num n1">${fmtInt(t.kcal)}<span class="tag-unit"> / ${fmtInt(g.kcal)} kcal</span></span>
        ${meter(t.kcal, g.kcal)}
        <span class="tag-sub">${t.kcal <= g.kcal ? `Kalan <b class="num-t">${fmtInt(g.kcal - t.kcal)} kcal</b>` : `<b class="num-t">${fmtInt(t.kcal - g.kcal)} kcal</b> fazla`}</span>
      </div>
    </section>
    <section class="panel">
      ${bar('Protein', t.p, g.p)}
      ${bar('Karbonhidrat', t.c, g.c)}
      ${bar('Yağ', t.f, g.f)}
      ${bar('Lif', t.fiber, g.fiber)}
      ${bar('Şeker', t.sugar, g.sugar, 'g', { limit: true })}
      ${bar('Sodyum', t.sodium, g.sodium, 'mg', { limit: true })}
    </section>

    <section class="action-grid">
      <label class="action ${hasKey ? '' : 'is-disabled'}">${icon('camera')}<span>Fotoğraf</span>
        <input type="file" accept="image/*" id="photo" class="visually-hidden" ${hasKey ? '' : 'disabled'}></label>
      <button class="action" id="describe" ${hasKey ? '' : 'disabled'}>${icon('pencil')}<span>Yazarak</span></button>
      <button class="action" id="manual">${icon('plus')}<span>Elle</span></button>
    </section>
    ${hasKey ? '' : '<p class="hint">Fotoğraf ve yazarak giriş için <a href="#/settings">Ayarlar</a>\'dan API key ekle.</p>'}

    ${
      favs.length
        ? `<h2 class="section-h">Favoriler</h2><div class="drink-row">${favs
            .map((f) => `<button class="drink-tag" data-fav="${f.id}"><span>${esc(f.name)}</span><b class="num-t">${fmtInt(f.kcal)} kcal</b></button>`)
            .join('')}</div>`
        : ''
    }

    <section class="panel">
      <div class="panel-head"><h2>Bugün yediklerin</h2></div>
      ${
        day.food.length
          ? `<ul class="rows">${[...day.food]
              .reverse()
              .map(
                (x) => `<li><button class="row-btn" data-edit="${x.id}">
                  <span class="num-t muted">${fmtTime(x.t)}</span>
                  <span class="grow">${esc(x.name)}${x.confidence ? ` <small class="conf conf-${x.confidence}">tahmin: ${CONF[x.confidence]}</small>` : ''}
                    <small class="muted block">P ${r1(x.p)} · K ${r1(x.c)} · Y ${r1(x.f)} g</small></span>
                  <b class="num-t">${fmtInt(x.kcal)}</b></button></li>`,
              )
              .join('')}</ul>`
          : '<p class="muted">Henüz kayıt yok. Fotoğraf çek ya da ne yediğini yaz.</p>'
      }
    </section>`;

  $('#photo')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) photoFlow(ctx, file);
  });
  $('#describe').addEventListener('click', () => hasKey && describeFlow(ctx));
  $('#manual').addEventListener('click', () => editDialog(ctx, null));
  $$('[data-fav]').forEach((b) =>
    b.addEventListener('click', async () => {
      const f = favs.find((x) => x.id === b.dataset.fav);
      const { id: _id, ...rest } = f;
      await addFood(ctx, { ...rest, source: 'favorite' });
      toast(`${f.name} eklendi`);
    }),
  );
  $$('[data-edit]').forEach((li) =>
    li.addEventListener('click', () => editDialog(ctx, day.food.find((x) => x.id === li.dataset.edit))),
  );
}

async function addFood(ctx, entry) {
  const d = await getDay();
  d.food.push({ id: uid(), t: Date.now(), ...entry });
  await saveDay(d);
  ctx.refresh();
}

async function runAnalysis(ctx, dialog, args) {
  const status = dialog.querySelector('.status');
  dialog.querySelectorAll('button').forEach((b) => (b.disabled = true));
  status.innerHTML = '<span class="spinner" aria-hidden="true"></span> Analiz ediliyor…';
  try {
    const res = await analyzeFood({ model: ctx.settings.model, ...args });
    if (!res.items.length) {
      status.textContent = res.note || 'Yiyecek bulunamadı.';
      dialog.querySelectorAll('button').forEach((b) => (b.disabled = false));
      return true;
    }
    await addFood(ctx, { ...res, source: args.imageBase64 ? 'photo' : 'text' });
    toast(`${res.name}: ${res.kcal} kcal eklendi`);
    return false;
  } catch (err) {
    status.textContent = friendlyError(err);
    dialog.querySelectorAll('button').forEach((b) => (b.disabled = false));
    return true; // dialog açık kalsın
  }
}

async function photoFlow(ctx, file) {
  const preview = URL.createObjectURL(file);
  const imageBase64 = imageToBase64(file); // arka planda küçült
  openDialog(
    `<h2>Fotoğraf analizi</h2>
     <img src="${preview}" class="preview" alt="Seçilen yemek fotoğrafı">
     <label>Not (isteğe bağlı)<input name="note" placeholder="ör. yarısını yedim, yağsız pişti"></label>
     <p class="status muted small"></p>
     <div class="row"><button value="cancel" class="btn ghost">Vazgeç</button><button class="btn">Analiz et</button></div>`,
    {
      onSubmit: async (fd) => {
        const dlg = $('#dialog');
        const keep = await runAnalysis(ctx, dlg, { imageBase64: await imageBase64, text: fd.get('note').trim() });
        if (!keep) URL.revokeObjectURL(preview);
        return keep;
      },
    },
  );
}

function describeFlow(ctx) {
  openDialog(
    `<h2>Ne yedin?</h2>
     <label>Açıklama<textarea name="text" rows="3" required placeholder="ör. 2 yumurtalı menemen, 1 dilim tam buğday ekmek, şekersiz çay"></textarea></label>
     <p class="status muted small"></p>
     <div class="row"><button value="cancel" class="btn ghost">Vazgeç</button><button class="btn">Hesapla</button></div>`,
    { onSubmit: (fd) => runAnalysis(ctx, $('#dialog'), { text: fd.get('text').trim() }) },
  );
}

function editDialog(ctx, entry) {
  const isNew = !entry;
  const e = entry || { name: '', kcal: 0, p: 0, c: 0, f: 0, fiber: 0, sugar: 0, sodium: 0 };
  const items = e.items?.length
    ? `<details><summary>AI dökümü (${e.items.length} kalem)</summary><ul class="rows">${e.items
        .map((i) => `<li><span class="grow">${esc(i.name)} <small class="muted">${esc(i.portion)}</small></span>${r0(i.kcal)} kcal</li>`)
        .join('')}</ul>${e.note ? `<p class="muted small">${esc(e.note)}</p>` : ''}</details>`
    : '';
  openDialog(
    `<h2>${isNew ? 'Elle ekle' : 'Düzenle'}</h2>
     <label>Ad<input name="name" value="${esc(e.name)}" required></label>
     ${isNew ? '' : `<label>Porsiyon çarpanı<select name="mult">
        ${[0.5, 0.75, 1, 1.25, 1.5, 2].map((m) => `<option value="${m}" ${m === 1 ? 'selected' : ''}>${m}×</option>`).join('')}</select></label>`}
     <div class="grid2">${FIELDS.map(
       ([k, l]) => `<label>${l}<input name="${k}" type="number" inputmode="decimal" step="0.1" min="0" value="${r1(e[k] || 0).replace(',', '.')}"></label>`,
     ).join('')}</div>
     ${items}
     <div class="row wrap">
       ${isNew ? '' : `<button value="delete" class="btn danger" formnovalidate>Sil</button><button value="fav" class="btn ghost">${icon('star')} Favori</button>`}
       <button value="cancel" class="btn ghost" formnovalidate>Vazgeç</button>
       <button value="save" class="btn">Kaydet</button>
     </div>`,
    {
      onSubmit: async (fd, action) => {
        const mult = Number(fd.get('mult') || 1);
        const vals = { name: fd.get('name').trim() };
        for (const [k] of FIELDS) vals[k] = Math.round(Number(fd.get(k) || 0) * mult * 10) / 10;
        const d = await getDay(entry ? dayKeyOf(entry) : undefined);
        if (action === 'delete') {
          d.food = d.food.filter((x) => x.id !== entry.id);
        } else if (action === 'fav') {
          const favs = (await get('favorites')) || [];
          favs.push({ id: uid(), ...vals });
          await set('favorites', favs);
          toast('Favorilere eklendi');
          return true;
        } else if (isNew) {
          d.food.push({ id: uid(), t: Date.now(), source: 'manual', ...vals });
        } else {
          d.food = d.food.map((x) => (x.id === entry.id ? { ...x, ...vals, items: mult === 1 ? x.items : undefined } : x));
        }
        await saveDay(d, entry ? dayKeyOf(entry) : undefined);
        ctx.refresh();
      },
    },
  );
}

const dayKeyOf = (entry) => dayKey(new Date(entry.t));

// ---------------- Hedefim ----------------
async function renderGoal(ctx) {
  const { settings } = ctx;
  const p = settings.profile;
  const plan = computePlan(p);
  const weights = (await get('weights')) || [];
  const opt = (list, cur) => list.map((x) => `<option value="${x.v}" ${String(x.v) === String(cur) ? 'selected' : ''}>${x.label}</option>`).join('');

  $('#food-body').innerHTML = `
    <section class="panel">
      <h2>Profil</h2>
      <form id="profile" class="grid2">
        <label>Cinsiyet<select name="sex"><option value="m" ${p.sex === 'm' ? 'selected' : ''}>Erkek</option><option value="f" ${p.sex === 'f' ? 'selected' : ''}>Kadın</option></select></label>
        <label>Yaş<input name="age" type="number" inputmode="numeric" min="14" max="100" value="${p.age ?? ''}"></label>
        <label>Boy (cm)<input name="height" type="number" inputmode="numeric" min="120" max="230" value="${p.height ?? ''}"></label>
        <label>Kilo (kg)<input name="weight" type="number" inputmode="decimal" step="0.1" min="30" max="300" value="${p.weight ?? ''}"></label>
        <label class="span2">Aktivite<select name="activity">${opt(ACTIVITY, p.activity)}</select></label>
        <label>Hedef<select name="goal">${opt(GOALS, p.goal)}</select></label>
        <label>Haftalık tempo<select name="rate" ${p.goal === 'maintain' ? 'disabled' : ''}>
          ${[0.25, 0.5, 0.75, 1].map((r) => `<option value="${r}" ${r === p.rate ? 'selected' : ''}>${String(r).replace('.', ',')} kg</option>`).join('')}</select></label>
        <label class="span2">Hedef kilo (kg)<input name="targetWeight" type="number" inputmode="decimal" step="0.1" value="${p.targetWeight ?? ''}" ${p.goal === 'maintain' ? 'disabled' : ''}></label>
      </form>
    </section>

    ${
      plan
        ? `<section class="panel">
        <h2>Önerilen günlük hedefler</h2>
        <div class="stats">
          <div><small>Bazal metabolizma</small><strong>${plan.bmr}</strong><small>kcal</small></div>
          <div><small>Günlük harcama</small><strong>${plan.tdee}</strong><small>kcal</small></div>
          <div class="accent"><small>Hedef kalori</small><strong>${plan.kcal}</strong><small>kcal</small></div>
          <div><small>VKİ</small><strong>${r1(plan.bmi)}</strong><small>${bmiLabel(plan.bmi)}</small></div>
        </div>
        ${plan.clamped ? '<p class="warn small">Hesaplanan kalori güvenli alt sınırın altında kaldı, alt sınır kullanıldı. Daha yavaş bir tempo seç.</p>' : ''}
        ${p.goal === 'gain' && p.rate > 0.5 ? '<p class="muted small">Kas kazanımı için haftalık 0,5 kg üst sınır olarak alındı.</p>' : ''}
        <table class="table">
          <tr><td>Protein</td><td>${plan.protein} g</td><td class="muted">${r1(plan.protein / p.weight)} g/kg</td></tr>
          <tr><td>Karbonhidrat</td><td>${plan.carbs} g</td><td class="muted">kalan enerji</td></tr>
          <tr><td>Yağ</td><td>${plan.fat} g</td><td class="muted">%27</td></tr>
          <tr><td>Lif</td><td>${plan.fiber} g</td><td class="muted">en az</td></tr>
          <tr><td>Eklenmiş şeker</td><td>&lt; ${plan.sugar} g</td><td class="muted">üst sınır</td></tr>
          <tr><td>Sodyum</td><td>&lt; ${plan.sodium} mg</td><td class="muted">≈ 5 g tuz</td></tr>
          <tr><td>Su</td><td>${(plan.water / 1000).toFixed(1).replace('.', ',')} L</td><td class="muted">33 ml/kg</td></tr>
        </table>
        ${plan.weeks ? `<p class="muted">Bu tempoyla hedef kiloya yaklaşık <strong>${plan.weeks} hafta</strong>.</p>` : ''}
        <button class="btn wide" id="apply">Bu hedefleri uygula</button>
      </section>`
        : '<section class="panel"><p class="muted">Yaş, boy ve kilonu girince günlük kalori, makro ve su önerilerin hesaplanır.</p></section>'
    }

    <section class="panel">
      <h2>Kilo takibi</h2>
      <form id="weight-form" class="inline-form">
        <input name="kg" type="number" inputmode="decimal" step="0.1" min="30" max="300" placeholder="Bugünkü kilon" required>
        <button class="btn">Kaydet</button>
      </form>
      ${weightChart(weights)}
      ${
        weights.length
          ? `<ul class="rows">${[...weights]
              .reverse()
              .slice(0, 8)
              .map((w) => `<li><span class="grow">${new Date(w.d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}</span>${r1(w.kg)} kg
                <button class="icon-btn" data-wdel="${w.d}" aria-label="Kilo kaydını sil">${icon('x')}</button></li>`)
              .join('')}</ul>`
          : '<p class="muted small">Haftada bir aynı saatte tartılman yeterli.</p>'
      }
    </section>

    <section class="panel">
      <h2>Mikro besin rehberi</h2>
      <table class="table small">${microTips(p)
        .map(([n, v, s]) => `<tr><td>${n}</td><td>${v}</td><td class="muted">${s}</td></tr>`)
        .join('')}</table>
      <p class="muted small">Genel yetişkin önerileridir. Hastalık, hamilelik ya da ilaç kullanımında doktoruna danış.</p>
    </section>`;

  $('#profile').addEventListener('change', async (e) => {
    const fd = new FormData(e.currentTarget);
    const num = (k) => (fd.get(k) === null || fd.get(k) === '' ? null : Number(fd.get(k)));
    settings.profile = {
      ...p,
      sex: fd.get('sex'),
      age: num('age'),
      height: num('height'),
      weight: num('weight'),
      activity: Number(fd.get('activity')),
      goal: fd.get('goal'),
      rate: num('rate') ?? p.rate,
      targetWeight: num('targetWeight') ?? p.targetWeight,
    };
    if (settings.autoWaterGoal && settings.profile.weight) settings.waterGoal = waterFromWeight(settings.profile.weight);
    await saveSettings(settings);
    ctx.refresh();
  });

  $('#apply')?.addEventListener('click', async () => {
    settings.goals = { kcal: plan.kcal, p: plan.protein, c: plan.carbs, f: plan.fat, fiber: plan.fiber, sugar: plan.sugar, sodium: plan.sodium };
    if (settings.autoWaterGoal) settings.waterGoal = plan.water;
    await saveSettings(settings);
    toast('Günlük hedefler güncellendi');
    ctx.afterWaterChange();
  });

  $('#weight-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const kg = Number(new FormData(e.target).get('kg'));
    const d = dayKey();
    const next = [...weights.filter((w) => w.d !== d), { d, kg }].sort((a, b) => a.d.localeCompare(b.d));
    await set('weights', next);
    settings.profile = { ...settings.profile, weight: kg };
    if (settings.autoWaterGoal) settings.waterGoal = waterFromWeight(kg);
    await saveSettings(settings);
    toast('Kilo kaydedildi');
    ctx.refresh();
  });

  $$('[data-wdel]').forEach((b) =>
    b.addEventListener('click', async () => {
      await set('weights', weights.filter((w) => w.d !== b.dataset.wdel));
      ctx.refresh();
    }),
  );
}

function weightChart(weights) {
  const pts = weights.slice(-12);
  if (pts.length < 2) return '';
  const w = 320;
  const h = 110;
  const min = Math.min(...pts.map((p) => p.kg)) - 0.5;
  const max = Math.max(...pts.map((p) => p.kg)) + 0.5;
  const x = (i) => 16 + (i / (pts.length - 1)) * (w - 32);
  const y = (kg) => 10 + (1 - (kg - min) / (max - min)) * (h - 30);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.kg)}`).join(' ');
  const diff = pts[pts.length - 1].kg - pts[0].kg;
  return `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Kilo grafiği">
      <path d="${line}" class="c-line" fill="none"/>
      ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.kg)}" r="3.5" class="c-dot"/>`).join('')}
      <text x="${w - 16}" y="${h - 4}" text-anchor="end" class="c-label">${diff > 0 ? '+' : ''}${r1(diff)} kg</text>
    </svg>`;
}
