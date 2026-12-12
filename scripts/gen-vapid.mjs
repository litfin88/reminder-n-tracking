// VAPID anahtar çifti üretir (push sunucusu için). Bir kez çalıştır, çıktıyı sakla.
const { subtle } = globalThis.crypto;
const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const raw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
const pub = Buffer.from(raw).toString('base64url');
const jwk = await subtle.exportKey('jwk', pair.privateKey);
console.log('VAPID_PUBLIC_KEY (wrangler.toml [vars]):\n' + pub + '\n');
console.log('VAPID_PRIVATE_JWK (npx wrangler secret put VAPID_PRIVATE_JWK ile yapıştır):\n' + JSON.stringify(jwk));
