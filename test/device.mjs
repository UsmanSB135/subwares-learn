import { webcrypto as crypto, createSign, generateKeyPairSync } from 'node:crypto';
import { b64u, unb64u } from '../src/webauthn.js';
export const rpId = 'learn.test', origin = 'https://learn.test'; const sha = b => crypto.subtle.digest('SHA-256', b).then(x => new Uint8Array(x));
const cat = (...a) => Uint8Array.from(a.flatMap(x => [...x]));
const u32 = n => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
const enc = (mt, n) => n < 24 ? [mt << 5 | n] : n < 256 ? [mt << 5 | 24, n] : [mt << 5 | 25, n >> 8, n & 255];
const cb = x => x instanceof Uint8Array ? [...enc(2, x.length), ...x] : typeof x === 'string' ? [...enc(3, x.length), ...new TextEncoder().encode(x)] : typeof x === 'number' ? (x >= 0 ? enc(0, x) : enc(1, -1 - x)) : x instanceof Map ? [...enc(5, x.size), ...[...x].flatMap(([k, v]) => [...cb(k), ...cb(v)])] : (() => { throw 1; })();
export async function device(kind) {
  const kp = generateKeyPairSync(kind === 'ec' ? 'ec' : 'rsa', kind === 'ec' ? { namedCurve: 'P-256' } : { modulusLength: 2048 }); const jwk = kp.publicKey.export({ format: 'jwk' }); const credId = crypto.getRandomValues(new Uint8Array(16));
  const cose = kind === 'ec' ? new Map([[1, 2], [3, -7], [-1, 1], [-2, unb64u(jwk.x)], [-3, unb64u(jwk.y)]]) : new Map([[1, 3], [3, -257], [-1, unb64u(jwk.n)], [-2, unb64u(jwk.e)]]);
  return { kp, credId, cose, kind, counter: 0,
    async create(ch, o = origin, flags = 0x45) { const cdj = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.create', challenge: ch, origin: o })); const ad = cat(await sha(new TextEncoder().encode(rpId)), [flags], u32(0), new Uint8Array(16), [0, 16], credId, Uint8Array.from(cb(cose))); return { clientDataJSON: b64u(cdj), attestationObject: b64u(Uint8Array.from(cb(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]])))) }; },
    async get(ch, o = origin, flags = 0x05, counter) { this.counter = counter ?? this.counter + 1; const cdj = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: ch, origin: o })); const ad = cat(await sha(new TextEncoder().encode(rpId)), [flags], u32(this.counter)); const data = cat(ad, await sha(cdj)); const s = createSign('SHA256'); s.update(data); const sig = s.sign(this.kind === 'ec' ? { key: kp.privateKey, dsaEncoding: 'der' } : kp.privateKey); return { clientDataJSON: b64u(cdj), authenticatorData: b64u(ad), signature: b64u(sig) }; } };
}
