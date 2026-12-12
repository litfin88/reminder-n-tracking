// Hedef hesaplamaları. Genel kabul görmüş formüller; tıbbi tavsiye değildir.

export const ACTIVITY = [
  { v: 1.2, label: 'Hareketsiz (masa başı)' },
  { v: 1.375, label: 'Hafif aktif (haftada 1-3 gün spor)' },
  { v: 1.55, label: 'Orta aktif (haftada 3-5 gün)' },
  { v: 1.725, label: 'Çok aktif (haftada 6-7 gün)' },
  { v: 1.9, label: 'Aşırı aktif (ağır iş + spor)' },
];

export const GOALS = [
  { v: 'lose', label: 'Kilo vermek' },
  { v: 'maintain', label: 'Kilomu korumak' },
  { v: 'gain', label: 'Kilo almak (kas)' },
];

export const waterFromWeight = (kg) => Math.round((kg * 33) / 50) * 50;

export function profileComplete(p) {
  return p.age > 0 && p.height > 0 && p.weight > 0;
}

export function computePlan(p) {
  if (!profileComplete(p)) return null;
  // Mifflin-St Jeor
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'f' ? -161 : 5);
  const tdee = bmr * p.activity;
  const kcalPerKg = 7700;
  let delta = 0;
  if (p.goal === 'lose') delta = -(p.rate * kcalPerKg) / 7;
  if (p.goal === 'gain') delta = (Math.min(p.rate, 0.5) * kcalPerKg) / 7;
  const floor = p.sex === 'f' ? 1200 : 1500;
  const kcal = Math.max(floor, Math.round((tdee + delta) / 10) * 10);
  const clamped = kcal !== Math.round((tdee + delta) / 10) * 10;

  const proteinPerKg = p.goal === 'lose' ? 2.0 : p.goal === 'gain' ? 1.8 : 1.6;
  const protein = Math.round(p.weight * proteinPerKg);
  const fat = Math.round((kcal * 0.27) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fiber = Math.round((kcal / 1000) * 14);
  const sugar = Math.round((kcal * 0.1) / 4); // eklenmiş şeker için WHO üst sınırı (%10)
  const sodium = 2000; // WHO önerisi (mg), ≈ 5 g tuz
  const water = waterFromWeight(p.weight);

  const bmi = p.weight / (p.height / 100) ** 2;
  let weeks = null;
  if (p.targetWeight && p.goal !== 'maintain') {
    const diff = Math.abs(p.weight - p.targetWeight);
    const rate = p.goal === 'gain' ? Math.min(p.rate, 0.5) : p.rate;
    weeks = Math.ceil(diff / rate);
  }

  return { bmr: Math.round(bmr), tdee: Math.round(tdee), kcal, clamped, protein, fat, carbs, fiber, sugar, sodium, water, bmi, weeks };
}

export function bmiLabel(bmi) {
  if (bmi < 18.5) return 'zayıf';
  if (bmi < 25) return 'normal';
  if (bmi < 30) return 'fazla kilolu';
  return 'obez';
}

// Mikro besinler için günlük genel öneriler (yetişkin). Bilgilendirme amaçlı.
export function microTips(p) {
  const f = p.sex === 'f';
  return [
    ['Lif', f ? '25 g' : '30-38 g', 'Sebze, baklagil, tam tahıl'],
    ['Kalsiyum', '1000 mg', 'Yoğurt, peynir, süt, ayran'],
    ['Demir', f ? '18 mg' : '8 mg', 'Kırmızı et, mercimek, ıspanak (C vitaminiyle)'],
    ['Magnezyum', f ? '310-320 mg' : '400-420 mg', 'Kuruyemiş, tam tahıl, yeşillik'],
    ['Potasyum', f ? '2600 mg' : '3400 mg', 'Muz, patates, kuru fasulye'],
    ['D vitamini', '600-800 IU', 'Güneş, yağlı balık, yumurta'],
    ['Omega-3', 'Haftada 2 porsiyon balık', 'Somon, sardalya, hamsi, ceviz'],
    ['Sodyum', '< 2000 mg', 'Tuz, turşu, hazır gıda, salamura peynir'],
  ];
}
