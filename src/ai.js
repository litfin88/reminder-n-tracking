// Claude API çağrıları. API key uygulamaya gömülü değil; kullanıcı Ayarlar'dan girer,
// cihazda (IndexedDB) saklanır ve istekler doğrudan tarayıcıdan Anthropic'e gider.
import { get } from './store.js';

// SDK yalnızca AI ilk kullanıldığında yüklenir (ilk açılış hafif kalsın).
let Anthropic = null;
const loadSdk = async () => (Anthropic ??= (await import('@anthropic-ai/sdk')).default);

export const MODELS = [
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5 — hızlı ve ucuz (önerilen)' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5 — daha dikkatli' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5 — en güçlü, en pahalı' },
];

async function client() {
  const apiKey = await get('apiKey');
  if (!apiKey) throw new Error('Önce Ayarlar bölümünden Anthropic API key gir.');
  await loadSdk();
  // Key kullanıcının kendi cihazında, kendisine ait: tarayıcıdan doğrudan çağrı bilinçli bir tercih.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

// Opus/Sonnet 5.5 güvenlik sınıflandırıcısı reddederse istek sunucu tarafında
// önerilen yedek modelde tekrar çalışır. Haiku 5.5'te bu özellik yok.
async function send(model, params) {
  const c = await client();
  const res = model.startsWith('claude-haiku')
    ? await c.messages.create({ model, ...params })
    : await c.beta.messages.create({
        model,
        ...params,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });

  if (res.stop_reason === 'refusal') throw new Error('Model bu isteği yanıtlamayı reddetti.');
  if (res.stop_reason === 'max_tokens') throw new Error('Yanıt yarıda kesildi, tekrar dene.');
  const text = res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  if (!text) throw new Error('Modelden boş yanıt geldi.');
  return text;
}

export function friendlyError(err) {
  if (!Anthropic) return err?.message || String(err);
  if (err instanceof Anthropic.AuthenticationError) return 'API key geçersiz.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'Bu key ile bu modele erişim yok.';
  if (err instanceof Anthropic.RateLimitError) return 'Çok fazla istek ya da kredi limiti. Biraz sonra dene.';
  if (err instanceof Anthropic.BadRequestError) return 'İstek reddedildi: ' + (err.error?.error?.message || err.message);
  if (err instanceof Anthropic.APIConnectionError) return 'Bağlantı yok. İnternetini kontrol et.';
  if (err instanceof Anthropic.APIError) return `API hatası (${err.status ?? '?'}).`;
  return err?.message || String(err);
}

export async function testKey(model) {
  const c = await client();
  await c.models.retrieve(model); // ücretsiz çağrı: key ve model erişimini doğrular
}

// ---- Yemek analizi ----
const NUM = { type: 'number' };
const FOOD_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Öğün için kısa Türkçe başlık' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          portion: { type: 'string', description: 'Tahmini miktar, örn. "1 kase (250 g)"' },
          kcal: NUM,
          protein_g: NUM,
          carbs_g: NUM,
          fat_g: NUM,
          fiber_g: NUM,
          sugar_g: NUM,
          sodium_mg: NUM,
        },
        required: ['name', 'portion', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g', 'sodium_mg'],
        additionalProperties: false,
      },
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    note: { type: 'string', description: 'En fazla bir cümlelik Türkçe not' },
  },
  required: ['name', 'items', 'confidence', 'note'],
  additionalProperties: false,
};

const FOOD_SYSTEM = `Sen bir beslenme uzmanısın ve Türk mutfağını iyi biliyorsun.
Görev: verilen fotoğraftaki ya da açıklamadaki yiyecek/içecekleri tanımla, porsiyonu tahmin et ve her kalem için kalori, makrolar (gram), lif, şeker (gram) ve sodyum (mg) ver.
- Porsiyonu tabak, kaşık, el gibi görsel referanslardan tahmin et. Kullanıcı notu varsa (ör. "yarısını yedim") ona göre ayarla.
- Görünmeyen yağ ve sosları da makul ölçüde hesaba kat.
- Emin olmadığında ortalama porsiyon varsay ve confidence alanını düşük tut.
- Yiyecek yoksa items boş dizi olsun ve note alanında nedenini söyle.`;

function normalizeFood(raw) {
  const items = (raw.items || []).map((i) => ({
    name: i.name,
    portion: i.portion,
    kcal: Math.round(i.kcal),
    p: +i.protein_g.toFixed(1),
    c: +i.carbs_g.toFixed(1),
    f: +i.fat_g.toFixed(1),
    fiber: +i.fiber_g.toFixed(1),
    sugar: +i.sugar_g.toFixed(1),
    sodium: Math.round(i.sodium_mg),
  }));
  const sum = (k) => +items.reduce((a, i) => a + i[k], 0).toFixed(1);
  return {
    name: raw.name,
    items,
    kcal: Math.round(sum('kcal')),
    p: sum('p'),
    c: sum('c'),
    f: sum('f'),
    fiber: sum('fiber'),
    sugar: sum('sugar'),
    sodium: Math.round(sum('sodium')),
    confidence: raw.confidence,
    note: raw.note,
  };
}

export async function analyzeFood({ model, imageBase64, text }) {
  const content = [];
  if (imageBase64) {
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imageBase64 } });
  }
  content.push({
    type: 'text',
    text: text ? `Kullanıcı notu: ${text}` : 'Fotoğraftaki öğünü analiz et.',
  });

  const out = await send(model, {
    max_tokens: 8000,
    system: FOOD_SYSTEM,
    output_config: { effort: imageBase64 ? 'medium' : 'low', format: { type: 'json_schema', schema: FOOD_SCHEMA } },
    messages: [{ role: 'user', content }],
  });
  return normalizeFood(JSON.parse(out));
}

// ---- Kısa rapor yorumu ----
export async function reportComment({ model, stats }) {
  return send(model, {
    max_tokens: 4000,
    system: `Kullanıcının su, beslenme ve görev verilerine bakıp Türkçe kısa bir değerlendirme yazıyorsun.
Kurallar: en fazla 3 kısa paragraf, toplam 120 kelimeyi geçme; başlık, madde işareti ya da markdown kullanma.
Rakamları tek tek tekrar sayma: kullanıcı onları zaten görüyor. Öne çıkan bir gözlem söyle ve uygulanabilir 1-2 öneri ver.
Samimi ama abartısız ol, tıbbi teşhis koyma.`,
    output_config: { effort: 'low' },
    messages: [{ role: 'user', content: JSON.stringify(stats) }],
  });
}

// ---- Görseli küçült (token ve maliyet için) ----
export async function imageToBase64(file, maxSide = 1024) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Görsel okunamadı.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82).split(',')[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}
