// Tek çizgi kalınlığında, 24px ızgarada çizilmiş ikon seti.
const P = {
  home: '<path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
  drop: '<path d="M12 3.5c3.5 4.4 6 7.7 6 10.6a6 6 0 0 1-12 0c0-2.9 2.5-6.2 6-10.6z"/>',
  plate: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3.5"/><path d="M2.5 4v5M4 4v16M5.5 4v5M21 4c-1.6 1-2 3-2 5s.6 2 2 2v9"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
  more: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  flame: '<path d="M12 21a6 6 0 0 0 6-6c0-3-2-5-3.5-7-.5 2-1.5 3-2.5 3 0-3-1-5.5-3-7 .3 3-3 5.5-3 11a6 6 0 0 0 6 6z"/>',
  crescent: '<path d="M15.5 4.5a8 8 0 1 0 4 11.5 6.5 6.5 0 1 1-4-11.5z"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  run: '<circle cx="14" cy="4.5" r="1.8"/><path d="m7 21 3-6 3 2v4M10 15l1.5-5L8 11 6 14M11.5 10l3 2.5H18"/>',
  star: '<path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  pin: '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  share: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M5 12v8h14v-8"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  // Yakında modülleri
  habit: '<path d="M5 12.5 9.5 17 19 7"/>',
  pill: '<rect x="3.5" y="9" width="17" height="6" rx="3" transform="rotate(-35 12 12)"/><path d="m9.5 8.5 5 7"/>',
  moon: '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  dumbbell: '<path d="M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12"/>',
  cart: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M10 3h4"/>',
  beads: '<circle cx="12" cy="5" r="1.8"/><circle cx="17.5" cy="8" r="1.8"/><circle cx="18.5" cy="14" r="1.8"/><circle cx="6.5" cy="8" r="1.8"/><circle cx="5.5" cy="14" r="1.8"/><path d="M12 17v4"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15 9-2 4-4 2 2-4z"/>',
  fridge: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 10h12M9 6v2M9 13v3"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8A5.5 5.5 0 0 0 7 9a4.5 4.5 0 0 0 0 9z"/>',
  mosque: '<path d="M12 2.8v2.4"/><path d="M6.5 12a5.5 5.5 0 0 1 11 0z"/><path d="M5.5 12h13v8.5h-13zM10.5 20.5v-3a1.5 1.5 0 0 1 3 0v3"/><path d="M2.5 20.5V9.5l1-2 1 2v11"/><path d="M2 20.5h20"/>',
};

export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
}
