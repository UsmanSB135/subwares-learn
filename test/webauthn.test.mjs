import { webcrypto as crypto, createSign, generateKeyPairSync } from 'node:crypto';
import { verifyRegistration, verifyAssertion, b64u, unb64u } from '../src/webauthn.js';
let fail = 0; const ok = async (m, f, expectErr) => { try { await f(); console.log((expectErr ? 'FAIL ' : 'PASS ') + m); if (expectErr) fail++; } catch (e) { console.log((expectErr ? 'PASS ' : 'FAIL ') + m + (expectErr ? '' : ' ' + e.message)); if (!expectErr) fail++; } };
const rpId = 'learn.test', origin = 'https://learn.test', sha = b => crypto.subtle.digest('SHA-256', b).then(x => new Uint8Array(x));
const cat = (...a) => Uint8Array.from(a.flatMap(x => [...x]));
const u32 = n => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
const enc = (mt, n) => n < 24 ? [mt << 5 | n] : n < 256 ? [mt << 5 | 24, n] : [mt << 5 | 25, n >> 8, n & 255];
const cb = x => x instanceof Uint8Array ? [...enc(2, x.length), ...x] : typeof x === 'string' ? [...enc(3, x.length), ...new TextEncoder().encode(x)] : typeof x === 'number' ? (x >= 0 ? enc(0, x) : enc(1, -1 - x)) : x instanceof Map ? [...enc(5, x.size), ...[...x].flatMap(([k, v]) => [...cb(k), ...cb(v)])] : (() => { throw 1; })();
async function device(kind) {
  const kp = generateKeyPairSync(kind === 'ec' ? 'ec' : 'rsa', kind === 'ec' ? { namedCurve: 'P-256' } : { modulusLength: 2048 }); const jwk = kp.publicKey.export({ format: 'jwk' }); const credId = crypto.getRandomValues(new Uint8Array(16));
  const cose = kind === 'ec' ? new Map([[1, 2], [3, -7], [-1, 1], [-2, unb64u(jwk.x)], [-3, unb64u(jwk.y)]]) : new Map([[1, 3], [3, -257], [-1, unb64u(jwk.n)], [-2, unb64u(jwk.e)]]);
  return { kp, credId, cose, kind, counter: 0,
    async create(ch, o = origin, flags = 0x45) { const cdj = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.create', challenge: ch, origin: o })); const ad = cat(await sha(new TextEncoder().encode(rpId)), [flags], u32(0), new Uint8Array(16), [0, 16], credId, Uint8Array.from(cb(cose))); return { clientDataJSON: b64u(cdj), attestationObject: b64u(Uint8Array.from(cb(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]])))) }; },
    async get(ch, o = origin, flags = 0x05, counter) { this.counter = counter ?? this.counter + 1; const cdj = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: ch, origin: o })); const ad = cat(await sha(new TextEncoder().encode(rpId)), [flags], u32(this.counter)); const data = cat(ad, await sha(cdj)); const s = createSign('SHA256'); s.update(data); const sig = s.sign(this.kind === 'ec' ? { key: kp.privateKey, dsaEncoding: 'der' } : kp.privateKey); return { clientDataJSON: b64u(cdj), authenticatorData: b64u(ad), signature: b64u(sig) }; } };
}
const base = { rpId, origins: [origin] };
for (const kind of ['ec', 'rsa']) {
  const d = await device(kind); let reg;
  await ok(kind + ': registration verifies', async () => { reg = await verifyRegistration({ ...base, response: await d.create('c1'), challenge: 'c1' }); if (reg.id !== b64u(d.credId)) throw new Error('id'); });
  await ok(kind + ': sign-in verifies and counter moves', async () => { const n = await verifyAssertion({ ...base, response: await d.get('c2'), challenge: 'c2', key: reg.key, counter: reg.counter }); if (n !== 1) throw new Error('counter'); });
  await ok(kind + ': wrong challenge refused', () => verifyAssertion({ ...base, response: d.get('x').then ? undefined : undefined, challenge: 'c3', key: reg.key, counter: 1 }).catch(e => { throw e; }), true).catch(() => {});
  await ok(kind + ': wrong challenge refused', async () => verifyAssertion({ ...base, response: await d.get('c3'), challenge: 'other', key: reg.key, counter: 1 }), true);
  await ok(kind + ': wrong origin refused', async () => verifyAssertion({ ...base, response: await d.get('c4', 'https://evil.test'), challenge: 'c4', key: reg.key, counter: 2 }), true);
  await ok(kind + ': replayed counter refused', async () => verifyAssertion({ ...base, response: await d.get('c5', origin, 0x05, 1), challenge: 'c5', key: reg.key, counter: 5 }), true);
  await ok(kind + ': no unlock (UV off) refused', async () => verifyAssertion({ ...base, response: await d.get('c6', origin, 0x01), challenge: 'c6', key: reg.key, counter: 5 }), true);
  await ok(kind + ': registration without unlock refused', async () => verifyRegistration({ ...base, response: await d.create('c7', origin, 0x41), challenge: 'c7' }), true);
  const other = await device(kind); const rk = await verifyRegistration({ ...base, response: await other.create('c8'), challenge: 'c8' });
  await ok(kind + ': another device cannot sign as this user', async () => verifyAssertion({ ...base, response: await other.get('c9'), challenge: 'c9', key: reg.key, counter: 0 }), true);
}
console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0);
