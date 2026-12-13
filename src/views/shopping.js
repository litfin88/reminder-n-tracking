import { get, set, uid } from '../store.js';
import { icon } from '../icons.js';
import { $, $$, esc, shareText, toast } from '../ui.js';

// 'shopping': [{ id, text, done, createdAt, doneAt }]
// 'shoppingFreq': { "<küçük harf>": { text, n, last } } — "Sık alınanlar" için
const norm = (s) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');

async function addItems(texts) {
  const list = (await get('shopping')) || [];
  const freq = (await get('shoppingFreq')) || {};
  const open = new Set(list.filter((x) => !x.done).map((x) => norm(x.text)));
  let added = 0;
  for (const raw of texts) {
    const text = raw.trim().replace(/\s+/g, ' ');
    const k = norm(text);
    if (!k || open.has(k)) continue;
    // Sepetteyse tekrar listeye al, yoksa yeni ekle
    const inCart = list.find((x) => x.done && norm(x.text) === k);
    if (inCart) Object.assign(inCart, { done: false, doneAt: null, createdAt: Date.now() });
    else list.push({ id: uid(), text, done: false, createdAt: Date.now(), doneAt: null });
    freq[k] = { text, n: (freq[k]?.n || 0) + 1, last: Date.now() };
    open.add(k);
    added++;
  }
  await set('shopping', list);
  await set('shoppingFreq', freq);
  return added;
}

export async function render(ctx) {
  const list = (await get('shopping')) || [];
  const freq = (await get('shoppingFreq')) || {};
  const todo = list.filter((x) => !x.done).sort((a, b) => a.createdAt - b.createdAt);
  const cart = list.filter((x) => x.done).sort((a, b) => b.doneAt - a.doneAt);
  const onList = new Set(todo.map((x) => norm(x.text)));
  const often = Object.entries(freq)
    .filter(([k, v]) => !onList.has(k) && v.n > 1)
    .sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)
    .slice(0, 12)
    .map(([, v]) => v.text);

  const row = (x) => `<li class="${x.done ? 'is-done' : ''}">
      <label class="check-row"><input type="checkbox" data-toggle="${x.id}" ${x.done ? 'checked' : ''}><span class="grow">${esc(x.text)}</span></label>
      <button class="icon-btn" data-del="${x.id}" aria-label="${esc(x.text)} sil">${icon('x')}</button></li>`;

  $('#view').innerHTML = `
    <header class="awning"><h1>Alışveriş</h1><p>${todo.length ? `${todo.length} ürün alınacak` : 'Liste boş'}${cart.length ? ` · ${cart.length} sepette` : ''}</p></header>

    <section class="panel">
      <form id="shop-form" class="inline-form">
        <input name="text" placeholder="Ürün ekle: süt, ekmek, 1 kg domates" autocomplete="off" enterkeyhint="done" maxlength="300" aria-label="Ürün">
        <button class="btn" aria-label="Listeye ekle">${icon('plus')}</button>
      </form>
      <p class="muted small">Virgülle ayırarak birden çok ürün ekleyebilirsin.</p>
    </section>

    ${
      often.length
        ? `<h2 class="section-h">Sık alınanlar</h2><div class="chips">${often
            .map((t) => `<button class="chip" data-often="${esc(t)}">${icon('plus', 'ic-inline')}${esc(t)}</button>`)
            .join('')}</div>`
        : ''
    }

    <section class="panel">
      <div class="panel-head"><h2>Alınacaklar</h2>${todo.length ? `<button class="link-btn" id="share">${icon('share', 'ic-inline')} Paylaş</button>` : ''}</div>
      ${todo.length ? `<ul class="rows">${todo.map(row).join('')}</ul>` : '<p class="muted">Alınacak bir şey yok.</p>'}
    </section>

    ${
      cart.length
        ? `<section class="panel"><div class="panel-head"><h2>Sepette</h2><button class="link-btn" id="clear-cart">Temizle</button></div>
          <ul class="rows">${cart.map(row).join('')}</ul></section>`
        : ''
    }`;

  const save = async (next) => {
    await set('shopping', next);
    ctx.refresh();
  };

  $('#shop-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const parts = new FormData(e.target).get('text').split(/[,\n;]/);
    const n = await addItems(parts);
    if (!n && parts.some((p) => p.trim())) toast('Zaten listede');
    await ctx.refresh();
    $('#shop-form input')?.focus();
  });

  $$('[data-often]').forEach((b) =>
    b.addEventListener('click', async () => {
      await addItems([b.dataset.often]);
      navigator.vibrate?.(10);
      ctx.refresh();
    }),
  );

  $$('[data-toggle]').forEach((c) =>
    c.addEventListener('change', () =>
      save(list.map((x) => (x.id === c.dataset.toggle ? { ...x, done: c.checked, doneAt: c.checked ? Date.now() : null } : x))),
    ),
  );

  $$('[data-del]').forEach((b) => b.addEventListener('click', () => save(list.filter((x) => x.id !== b.dataset.del))));

  $('#clear-cart')?.addEventListener('click', async () => {
    await save(list.filter((x) => !x.done));
    toast(`${cart.length} ürün temizlendi`, { label: 'Geri al', run: () => save(list) });
  });

  $('#share')?.addEventListener('click', () => shareText('Alışveriş listesi', todo.map((x) => `• ${x.text}`).join('\n')));
}
