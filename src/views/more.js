import { $ } from '../ui.js';
import { icon } from '../icons.js';

// Modül menüsü. Yeni modüller buraya eklenir; hazır olmayanlar "yakında" olarak listelenir.
const MODULES = [
  { href: '#/meds', icon: 'pill', label: 'İlaç / vitamin', desc: 'Doz saatleri, hatırlatma, takip' },
  { href: '#/shopping', icon: 'cart', label: 'Alışveriş listesi', desc: 'Liste, sık alınanlar, paylaş' },
  { href: '#/qibla', icon: 'compass', label: 'Kıble', desc: 'Pusula, kıble açısı ve mesafe' },
  { href: '#/report', icon: 'chart', label: 'Rapor', desc: 'Günlük, haftalık, aylık kısa özet' },
  { href: '#/settings', icon: 'gear', label: 'Ayarlar', desc: 'API key, hatırlatmalar, ezan, yedek' },
];

const SOON = [
  ['habit', 'Alışkanlıklar'],
  ['moon', 'Uyku'],
  ['dumbbell', 'Antrenman'],
  ['timer', 'Odak zamanlayıcı'],
  ['beads', 'Tesbih'],
  ['crescent', 'Ramazan modu'],
  ['mosque', 'Namaz / kaza takibi'],
  ['fridge', 'Buzdolabından tarif'],
  ['cloud', 'Cihazlar arası senkron'],
];

export async function render() {
  $('#view').innerHTML = `
    <header class="awning"><h1>Daha fazla</h1><p>Modüller ve ayarlar</p></header>
    <nav class="module-list panel">
      ${MODULES.map(
        (m) => `<a href="${m.href}" class="module">${icon(m.icon, 'm-icon')}
          <span class="grow"><b>${m.label}</b><small class="muted block">${m.desc}</small></span>${icon('chevron')}</a>`,
      ).join('')}
    </nav>
    <h2 class="section-h">Yakında</h2>
    <div class="soon-grid">${SOON.map(([i, l]) => `<div class="soon">${icon(i)}<span>${l}</span></div>`).join('')}</div>`;
}
