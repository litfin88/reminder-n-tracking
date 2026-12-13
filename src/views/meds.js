import { dayKey, uid } from '../store.js';
import { NOTES, WEEKDAYS, dosesFor, getMedLog, getMeds, saveMeds, scheduleText, setTaken } from '../meds.js';
import { icon } from '../icons.js';
import { $, $$, esc, openDialog, toast } from '../ui.js';

const DAY_NAMES = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const noteLabel = (n) => NOTES.find(([k]) => k === n)?.[1] || '';

// Bugünün dozları: Bugün ekranında ve İlaç ekranında aynı satırlar.
export function doseRows(doses, log, now = Date.now()) {
  return `<ul class="rows">${doses
    .map((x) => {
      const taken = !!log[x.key];
      const late = !taken && x.t < now - 30 * 60e3;
      const sub = [x.med.dose, noteLabel(x.med.note)].filter(Boolean).join(' · ');
      return `<li class="${taken ? 'is-done' : ''}"><label class="check-row">
        <input type="checkbox" data-dose="${esc(x.key)}" ${taken ? 'checked' : ''}>
        <span class="num-t dose-time ${late ? 'late' : 'muted'}">${x.time}</span>
        <span class="grow">${esc(x.med.name)}${sub ? `<small class="muted block">${esc(sub)}</small>` : ''}</span></label></li>`;
    })
    .join('')}</ul>`;
}

export function bindDoseRows(root, ctx) {
  $$('[data-dose]', root).forEach((c) =>
    c.addEventListener('change', async () => {
      await setTaken(c.dataset.dose, c.checked);
      if (c.checked) navigator.vibrate?.(15);
      ctx.afterMedChange();
    }),
  );
}

async function week(meds) {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const end = new Date(d);
    end.setHours(23, 59, 59, 999);
    const doses = dosesFor(
      meds.filter((m) => (m.createdAt || 0) <= end.getTime()),
      d,
    );
    const log = await getMedLog(dayKey(d));
    out.push({ d, total: doses.length, taken: doses.filter((x) => log[x.key]).length, today: i === 0 });
  }
  return out;
}

export async function render(ctx) {
  const meds = await getMeds();
  const log = await getMedLog();
  const doses = dosesFor(meds);
  const taken = doses.filter((x) => log[x.key]).length;
  const days = meds.length ? await week(meds) : [];

  $('#view').innerHTML = `
    <header class="awning"><h1>İlaç / vitamin</h1><p>${
      doses.length ? `Bugün ${taken} / ${doses.length} doz alındı` : meds.length ? 'Bugün doz yok' : 'Doz saatlerini ekle, saatinde hatırlatayım'
    }</p></header>

    ${
      doses.length
        ? `<section class="panel"><div class="panel-head"><h2>Bugün</h2><span class="muted small num-t">${taken} / ${doses.length}</span></div>${doseRows(doses, log)}</section>`
        : ''
    }

    ${
      days.some((x) => x.total)
        ? `<section class="panel"><div class="panel-head"><h2>Son 7 gün</h2><span class="muted small">alınan / planlanan</span></div>
          <div class="week-strip">${days
            .map(
              (x) => `<div class="${x.total && x.taken === x.total ? 'full' : ''} ${!x.today && x.taken < x.total ? 'miss' : ''}">
                <small>${DAY_NAMES[x.d.getDay()]}</small><b class="num-t">${x.total ? `${x.taken}/${x.total}` : '–'}</b></div>`,
            )
            .join('')}</div></section>`
        : ''
    }

    <section class="panel">
      <div class="panel-head"><h2>İlaçlarım</h2></div>
      ${
        meds.length
          ? `<ul class="rows">${meds
              .map(
                (m) => `<li><button class="row-btn" data-edit="${m.id}">${icon('pill', 'm-icon')}
                  <span class="grow">${esc(m.name)}${m.dose ? ` <span class="muted">· ${esc(m.dose)}</span>` : ''}
                  <small class="muted block">${esc(scheduleText(m))}${m.notify === false ? ' · bildirim kapalı' : ''}</small></span>${icon('chevron')}</button></li>`,
              )
              .join('')}</ul>`
          : '<p class="muted">Henüz ilaç ya da vitamin eklemedin.</p>'
      }
      <button class="btn wide" id="add-med">${icon('plus')} İlaç / vitamin ekle</button>
    </section>
    <p class="hint">Uygulama kapalıyken bildirim için Ayarlar'da push sunucusuna bağlı olmalısın. Bildirimdeki “Aldım” ile dozu uygulamayı açmadan işaretleyebilirsin.</p>`;

  bindDoseRows($('#view'), ctx);
  $('#add-med').addEventListener('click', () => editMed(ctx, null, meds));
  $$('[data-edit]').forEach((b) => b.addEventListener('click', () => editMed(ctx, meds.find((m) => m.id === b.dataset.edit), meds)));
}

const timeRow = (v) =>
  `<div class="time-row"><input type="time" name="time" value="${v}" required aria-label="Doz saati">
    <button type="button" class="icon-btn" data-rm-time aria-label="Bu saati kaldır">${icon('x')}</button></div>`;

function editMed(ctx, med, meds) {
  const m = med || { name: '', dose: '', times: ['09:00'], days: [], note: '', notify: true };
  const daySet = new Set(m.days?.length ? m.days : WEEKDAYS.map(([d]) => d));

  openDialog(
    `<h2>${med ? 'Düzenle' : 'İlaç / vitamin ekle'}</h2>
     <label>Ad<input name="name" required maxlength="40" value="${esc(m.name)}" placeholder="ör. D vitamini" autocomplete="off"></label>
     <label>Doz<input name="dose" maxlength="30" value="${esc(m.dose)}" placeholder="ör. 1 tablet, 1000 IU" autocomplete="off"></label>
     <fieldset class="field"><legend>Saatler</legend>
       <div class="time-list" id="times">${m.times.map(timeRow).join('')}</div>
       <button type="button" class="btn ghost" id="add-time">${icon('plus')} Saat ekle</button>
     </fieldset>
     <fieldset class="field"><legend>Günler</legend>
       <div class="day-chips">${WEEKDAYS.map(
         ([d, l]) => `<label class="day-chip"><input type="checkbox" name="day" value="${d}" ${daySet.has(d) ? 'checked' : ''}><span>${l}</span></label>`,
       ).join('')}</div>
       <p class="muted small">Hepsi seçiliyse her gün. Haftada bir alınanlar için tek gün seç.</p>
     </fieldset>
     <label>Ne zaman alınır<select name="note">${NOTES.map(([k, l]) => `<option value="${k}" ${k === (m.note || '') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
     <label class="check"><input type="checkbox" name="notify" ${m.notify !== false ? 'checked' : ''}> Saatinde bildirim gönder</label>
     <div class="row">${med ? '<button type="button" class="btn ghost danger" id="del-med">Sil</button>' : ''}<button type="button" class="btn ghost" data-close>Vazgeç</button><button class="btn">Kaydet</button></div>`,
    {
      onOpen: (d) => {
        const list = $('#times', d);
        const sync = () => $$('[data-rm-time]', list).forEach((b) => (b.disabled = list.children.length < 2));
        list.addEventListener('click', (e) => {
          const b = e.target.closest('[data-rm-time]');
          if (b && list.children.length > 1) b.parentElement.remove();
          sync();
        });
        $('#add-time', d).addEventListener('click', () => {
          if (list.children.length >= 6) return toast('En fazla 6 saat');
          list.insertAdjacentHTML('beforeend', timeRow(''));
          list.lastElementChild.querySelector('input').focus();
          sync();
        });
        sync();
        $$('[data-close]', d).forEach((b) => (b.onclick = () => d.close()));
        $('#del-med', d)?.addEventListener('click', async () => {
          if (!confirm(`${med.name} silinsin mi?`)) return;
          d.close();
          await saveMeds(meds.filter((x) => x.id !== med.id));
          ctx.afterMedChange();
        });
      },
      onSubmit: async (fd) => {
        const name = fd.get('name').trim();
        const times = [...new Set(fd.getAll('time').filter(Boolean))].sort();
        if (!name || !times.length) return true;
        const days = fd.getAll('day').map(Number);
        const next = {
          ...m,
          id: med?.id || uid(),
          createdAt: med?.createdAt || Date.now(),
          name,
          dose: fd.get('dose').trim(),
          times,
          days: days.length === 7 || !days.length ? [] : days,
          note: fd.get('note'),
          notify: fd.get('notify') === 'on',
          active: true,
        };
        await saveMeds(med ? meds.map((x) => (x.id === med.id ? next : x)) : [...meds, next]);
        if (next.notify && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
        toast(med ? 'Kaydedildi' : `${name} eklendi`);
        ctx.afterMedChange();
      },
    },
  );
}
