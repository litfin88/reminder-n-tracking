export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export const fmtTime = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
export const fmtL = (ml) => litres(ml) + ' L';
export const litres = (ml) => (ml / 1000).toFixed(Math.round(ml) % 100 ? 2 : 1).replace('.', ',');
export const fmtInt = (n) => Math.round(n || 0).toLocaleString('tr-TR');
export const r0 = (n) => Math.round(n || 0);
export const r1 = (n) => (Math.round((n || 0) * 10) / 10).toString().replace('.', ',');

let toastTimer;
export function toast(msg, action) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.textContent = action.label;
    b.onclick = () => {
      el.hidden = true;
      action.run();
    };
    el.append(b);
  }
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), action ? 5000 : 2800);
}

// Basit modal: html içerir, form submit'te onSubmit(FormData) çağrılır.
export function openDialog(html, { onSubmit, onOpen } = {}) {
  const d = $('#dialog');
  d.innerHTML = `<form method="dialog">${html}</form>`;
  const form = d.querySelector('form');
  form.querySelectorAll('button[value="cancel"]').forEach((b) => (b.formNoValidate = true));
  form.onsubmit = async (e) => {
    const submitter = e.submitter;
    if (submitter?.value === 'cancel') return;
    if (onSubmit) {
      e.preventDefault();
      const keep = await onSubmit(new FormData(form), submitter?.value);
      if (keep !== true) d.close();
    }
  };
  d.showModal();
  onOpen?.(d);
  return d;
}

export function meter(value, max, cls = '') {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return `<div class="meter ${cls}" role="progressbar" aria-valuemin="0" aria-valuemax="${Math.round(max)}" aria-valuenow="${Math.round(value)}"><i style="width:${pct}%"></i></div>`;
}

// İmza hareketi: etiket yeni değere "yeniden fiyatlanır" (sayı sayar, kart iğnesinde bir kez sallanır).
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function reprice(tagEl, numEl, from, to, fmt) {
  if (!tagEl || !numEl || from === to) return;
  if (reduced()) return;
  tagEl.classList.remove('swing');
  void tagEl.offsetWidth;
  tagEl.classList.add('swing');
  const t0 = performance.now();
  const dur = 650;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - k, 4);
    numEl.textContent = fmt(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
    else numEl.textContent = fmt(to);
  };
  numEl.textContent = fmt(from);
  requestAnimationFrame(step);
}

export function bar(label, value, goal, unit = 'g', { limit = false } = {}) {
  const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0;
  const over = limit && value > goal;
  return `<div class="bar ${over ? 'over' : ''}">
    <div class="bar-head"><span>${label}</span><span class="num-t">${fmtInt(value)} <small>/ ${limit ? 'en çok ' : ''}${fmtInt(goal)} ${unit}</small></span></div>
    <div class="meter"><i style="width:${pct}%"></i></div>
  </div>`;
}

// Hazır su miktarları için basit kap çizimleri
export function vesselSvg(shape) {
  const common = 'class="vessel" viewBox="0 0 40 56" aria-hidden="true"';
  switch (shape) {
    case 'glass':
      return `<svg ${common}><path d="M8 10h24l-3 38H11z" class="v-out"/><path d="M10.5 26h19l-1.8 20H12.3z" class="v-in"/></svg>`;
    case 'mug':
      return `<svg ${common}><rect x="6" y="14" width="22" height="32" rx="3" class="v-out"/><path d="M28 20h4a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-4" class="v-out" fill="none"/><rect x="8" y="26" width="18" height="18" rx="2" class="v-in"/></svg>`;
    case 'bottle':
      return `<svg ${common}><path d="M16 4h8v6l4 6v34a2 2 0 0 1-2 2H14a2 2 0 0 1-2-2V16l4-6z" class="v-out"/><path d="M14 24h12v24H14z" class="v-in"/></svg>`;
    default:
      return `<svg ${common}><path d="M15 2h10v5l6 8v37a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2V15l6-8z" class="v-out"/><path d="M11 20h18v31H11z" class="v-in"/></svg>`;
  }
}

export async function shareText(title, text) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  await navigator.clipboard.writeText(text);
  toast('Panoya kopyalandı');
}
