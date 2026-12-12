// Track&Tie push sunucusu. Sadece "uyandırma" gönderir: push gövdesi boştur,
// bildirimin içeriğine telefondaki service worker kendi verisine bakarak karar verir.
// Sunucuda görev metni, yemek, su miktarı gibi hiçbir kişisel içerik tutulmaz.

const PUSH_HOSTS = [/\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export default {
  async fetch(req, env) {
    const cors = {
      'access-control-allow-origin': env.ALLOWED_ORIGIN || '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type,x-invite',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'content-type': 'application/json' } });

    if (env.INVITE_CODE && req.headers.get('x-invite') !== env.INVITE_CODE) return json({ error: 'davet kodu hatalı' }, 403);

    const { pathname } = new URL(req.url);
    try {
      if (req.method === 'GET' && pathname === '/vapid') return json({ publicKey: env.VAPID_PUBLIC_KEY });
      if (req.method !== 'POST') return json({ error: 'not found' }, 404);
      const body = await req.json();
      const now = Date.now();

      if (pathname === '/subscribe') {
        const sub = body.subscription;
        const url = new URL(sub?.endpoint || 'invalid:');
        if (url.protocol !== 'https:' || !PUSH_HOSTS.some((r) => r.test(url.hostname))) return json({ error: 'geçersiz abonelik' }, 400);
        const id = await sha256Hex(sub.endpoint);
        await env.DB.prepare(
          `INSERT INTO subs (id, sub, prefs, created, updated) VALUES (?1, ?2, ?3, ?4, ?4)
           ON CONFLICT(id) DO UPDATE SET sub = ?2, prefs = ?3, updated = ?4`,
        )
          .bind(id, JSON.stringify(sub), JSON.stringify(cleanPrefs(body.prefs)), now)
          .run();
        return json({ id });
      }

      const id = String(body.id || '');
      if (!/^[0-9a-f]{32}$/.test(id)) return json({ error: 'id gerekli' }, 400);

      if (pathname === '/prefs') {
        await env.DB.prepare('UPDATE subs SET prefs = ?2, updated = ?3 WHERE id = ?1').bind(id, JSON.stringify(cleanPrefs(body.prefs)), now).run();
        return json({ ok: true });
      }
      if (pathname === '/state') {
        const sets = [];
        const vals = [id];
        const add = (col, v) => {
          vals.push(v);
          sets.push(`${col} = ?${vals.length}`);
        };
        if (Number.isFinite(body.lastDrinkAt)) add('last_drink', body.lastDrinkAt);
        if (Number.isFinite(body.pausedUntil)) add('paused_until', body.pausedUntil);
        if (Array.isArray(body.alarms)) add('alarms', JSON.stringify(body.alarms.filter(Number.isFinite).slice(0, 300)));
        add('updated', now);
        await env.DB.prepare(`UPDATE subs SET ${sets.join(', ')} WHERE id = ?1`).bind(...vals).run();
        return json({ ok: true });
      }
      if (pathname === '/unsubscribe') {
        await env.DB.prepare('DELETE FROM subs WHERE id = ?1').bind(id).run();
        return json({ ok: true });
      }
      return json({ error: 'not found' }, 404);
    } catch (err) {
      return json({ error: String(err.message || err) }, 500);
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(tick(env));
  },
};

function cleanPrefs(p = {}) {
  const hhmm = (s, d) => (/^\d{2}:\d{2}$/.test(s) ? s : d);
  return {
    enabled: !!p.enabled,
    start: hhmm(p.start, '09:00'),
    end: hhmm(p.end, '22:00'),
    interval: Math.min(600, Math.max(15, Number(p.interval) || 90)),
    tz: typeof p.tz === 'string' ? p.tz : 'Europe/Istanbul',
  };
}

function minutesInTz(now, tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    const get = (t) => Number(parts.find((p) => p.type === t).value);
    return get('hour') * 60 + get('minute');
  } catch {
    return null;
  }
}
const toMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));

async function tick(env) {
  const now = Date.now();
  const { results } = await env.DB.prepare('SELECT * FROM subs').all();
  const updates = [];
  const jwtCache = new Map();

  await Promise.all(
    results.map(async (row) => {
      const prefs = JSON.parse(row.prefs);
      const alarms = JSON.parse(row.alarms || '[]');

      // Görev / ezan: son 2 dakika içinde zamanı gelen var mı (cron dakikalık)
      const alarmDue = alarms.some((t) => t <= now + 30e3 && t > now - 120e3);
      const rest = alarms.filter((t) => t > now + 30e3);

      // Su: pencere içinde, duraklatılmamış, son içme/son bildirimden bu yana aralık dolmuş
      let waterDue = false;
      const nowMin = minutesInTz(now, prefs.tz);
      if (prefs.enabled && nowMin !== null && row.paused_until < now) {
        const start = toMin(prefs.start);
        const end = toMin(prefs.end);
        if (nowMin >= start && nowMin < end) {
          const windowStart = now - (nowMin - start) * 60e3;
          waterDue = now - Math.max(row.last_drink, row.last_sent, windowStart) >= prefs.interval * 60e3;
        }
      }

      if (rest.length !== alarms.length) {
        updates.push(env.DB.prepare('UPDATE subs SET alarms = ?2 WHERE id = ?1').bind(row.id, JSON.stringify(rest)));
      }
      if (!alarmDue && !waterDue) return;

      const status = await sendPush(env, JSON.parse(row.sub), jwtCache);
      if (status === 404 || status === 410) {
        updates.push(env.DB.prepare('DELETE FROM subs WHERE id = ?1').bind(row.id));
      } else if (waterDue) {
        updates.push(env.DB.prepare('UPDATE subs SET last_sent = ?2 WHERE id = ?1').bind(row.id, now));
      }
    }),
  );
  if (updates.length) await env.DB.batch(updates);
}

// ---- Web Push (VAPID, boş gövde: şifreleme gerekmez) ----
async function sendPush(env, sub, jwtCache) {
  const aud = new URL(sub.endpoint).origin;
  if (!jwtCache.has(aud)) jwtCache.set(aud, await vapidJwt(env, aud));
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      authorization: `vapid t=${jwtCache.get(aud)}, k=${env.VAPID_PUBLIC_KEY}`,
      ttl: '600',
      urgency: 'high',
      'content-length': '0',
    },
  });
  return res.status;
}

const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const enc = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));

async function vapidJwt(env, aud) {
  const key = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE_JWK), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT })}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64url(sig)}`;
}

async function sha256Hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
