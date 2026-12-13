// Passkey (WebAuthn) verification using only Web Crypto. Supports ES256 and RS256, "none" attestation.
// The server never receives a fingerprint or a face. It receives a public key and signatures made after the device's own unlock.
const te = new TextEncoder();
export const b64u = u8 => btoa(String.fromCharCode(...new Uint8Array(u8))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = s => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const sha = async d => new Uint8Array(await crypto.subtle.digest('SHA-256', d));
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// ---- minimal CBOR reader (enough for attestation objects and COSE keys) ----
function cbor(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); let p = 0;
  const num = (ai) => { if (ai < 24) return ai; if (ai === 24) return buf[p++]; if (ai === 25) { const x = v.getUint16(p); p += 2; return x; } if (ai === 26) { const x = v.getUint32(p); p += 4; return x; } throw new Error('cbor: large number'); };
  const item = () => {
    const ib = buf[p++], mt = ib >> 5, ai = ib & 31;
    if (mt === 0) return num(ai); if (mt === 1) return -1 - num(ai);
    if (mt === 2) { const n = num(ai), r = buf.slice(p, p + n); p += n; return r; }
    if (mt === 3) { const n = num(ai), r = new TextDecoder().decode(buf.slice(p, p + n)); p += n; return r; }
    if (mt === 4) { const n = num(ai), a = []; for (let i = 0; i < n; i++) a.push(item()); return a; }
    if (mt === 5) { const n = num(ai), m = new Map(); for (let i = 0; i < n; i++) { const k = item(); m.set(k, item()); } return m; }
    throw new Error('cbor: unsupported type');
  };
  const out = item(); return { out, used: p };
}
// ASN.1 DER ECDSA signature -> raw r||s (64 bytes) for Web Crypto
function derToRaw(der) {
  let p = 2; if (der[1] & 0x80) p += der[1] & 0x7f;
  const rd = () => { p++; let l = der[p++]; let x = der.slice(p, p + l); p += l; while (x.length > 32 && x[0] === 0) x = x.slice(1); const o = new Uint8Array(32); o.set(x, 32 - x.length); return o; };
  const r = rd(), s = rd(); const o = new Uint8Array(64); o.set(r, 0); o.set(s, 32); return o;
}
function coseToKey(m) {
  const kty = m.get(1), alg = m.get(3);
  if (kty === 2 && alg === -7 && m.get(-1) === 1) return { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64u(m.get(-2)), y: b64u(m.get(-3)), ext: true } };
  if (kty === 3 && alg === -257) return { alg: -257, jwk: { kty: 'RSA', n: b64u(m.get(-1)), e: b64u(m.get(-2)), alg: 'RS256', ext: true } };
  throw new Error('Unsupported passkey type');
}
const FLAG_UP = 1, FLAG_UV = 4, FLAG_AT = 64;
function checkClient(cdj, type, challenge, origins) {
  const c = JSON.parse(new TextDecoder().decode(cdj));
  if (c.type !== type) throw new Error('Wrong ceremony'); if (c.challenge !== challenge) throw new Error('Challenge mismatch');
  if (!origins.includes(c.origin)) throw new Error('Origin not allowed'); if (c.crossOrigin) throw new Error('Cross-origin blocked');
}
// Registration. Returns { id, key:{alg,jwk}, counter }.
export async function verifyRegistration({ response, challenge, rpId, origins }) {
  const cdj = unb64u(response.clientDataJSON); checkClient(cdj, 'webauthn.create', challenge, origins);
  const att = cbor(unb64u(response.attestationObject)).out; const ad = att.get('authData');
  if (!eq(ad.slice(0, 32), await sha(te.encode(rpId)))) throw new Error('Wrong site');
  const fl = ad[32]; if (!(fl & FLAG_UP) || !(fl & FLAG_UV) || !(fl & FLAG_AT)) throw new Error('Fingerprint or face unlock was not used');
  const counter = new DataView(ad.buffer, ad.byteOffset).getUint32(33); let p = 37 + 16; const idLen = (ad[p] << 8) | ad[p + 1]; p += 2;
  const id = ad.slice(p, p + idLen); p += idLen; const { out } = cbor(ad.slice(p));
  return { id: b64u(id), key: coseToKey(out), counter };
}
// Sign-in or attendance check. Returns the new counter.
export async function verifyAssertion({ response, challenge, rpId, origins, key, counter }) {
  const cdj = unb64u(response.clientDataJSON); checkClient(cdj, 'webauthn.get', challenge, origins);
  const ad = unb64u(response.authenticatorData);
  if (!eq(ad.slice(0, 32), await sha(te.encode(rpId)))) throw new Error('Wrong site');
  if (!(ad[32] & FLAG_UP) || !(ad[32] & FLAG_UV)) throw new Error('Fingerprint or face unlock was not used');
  const n = new DataView(ad.buffer, ad.byteOffset).getUint32(33); if ((n || counter) && n <= counter) throw new Error('This passkey looks cloned');
  const data = new Uint8Array([...ad, ...(await sha(cdj))]); let sig = unb64u(response.signature), good;
  if (key.alg === -7) good = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('jwk', key.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), derToRaw(sig), data);
  else good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', await crypto.subtle.importKey('jwk', key.jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']), sig, data);
  if (!good) throw new Error('Signature not valid'); return n;
}
