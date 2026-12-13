import { J, bad, rid, readToken } from './util.js';
import { verifyAssertion, b64u } from './webauthn.js';
export const em = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e || '');
export const ip = r => r.headers.get('cf-connecting-ip') || 'local';
export const rp = (req, env) => { const u = new URL(req.url); return { rpId: env.RP_ID || u.hostname, origins: [u.origin] }; };
export async function hit(env, key, max, win) { const now = Date.now(); let r = await env.DB.prepare('SELECT n, until FROM fails WHERE k=?').bind(key).first(); if (!r || r.until < now) r = { n: 0, until: now + win }; r.n++; await env.DB.prepare('INSERT OR REPLACE INTO fails (k,n,until) VALUES (?,?,?)').bind(key, r.n, r.until).run(); return r.n > max; }
export const blocked = async (env, key, max) => { const r = await env.DB.prepare('SELECT n, until FROM fails WHERE k=?').bind(key).first(); return !!(r && r.until > Date.now() && r.n >= max); };
export const body = async req => { try { return await req.json(); } catch (e) { return {}; } };
export const newChallenge = async (env, userId) => { const c = b64u(crypto.getRandomValues(new Uint8Array(32))); await env.DB.prepare('INSERT INTO challenges (id,user_id,challenge,expires) VALUES (?,?,?,?)').bind(rid('c_'), userId || '', c, Date.now() + 300000).run(); return c; };
export const useChallenge = async (env, c, userId) => { const r = await env.DB.prepare('SELECT id FROM challenges WHERE challenge=? AND user_id=? AND expires>?').bind(c, userId || '', Date.now()).first(); if (!r) return false; await env.DB.prepare('DELETE FROM challenges WHERE id=?').bind(r.id).run(); return true; };
export const pub = u => ({ id: u.id, role: u.role, name: u.name, email: u.email, reg_no: u.reg_no, school_id: u.school_id });


export const cdChallenge = r => { const s = String(r.clientDataJSON).replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(atob(s.padEnd(Math.ceil(s.length / 4) * 4, '='))).challenge; };
// Checks one fingerprint/face assertion for user u. Returns null when good, or an error Response.
export async function assertBio(env, req, u, b) {
  if (await blocked(env, 'pk:' + u.id, 10)) return bad('Too many failed checks. Wait 15 minutes.', 429);
  const k = await env.DB.prepare('SELECT * FROM passkeys WHERE id=? AND user_id=?').bind(String(b.id || '').slice(0, 200), u.id).first(); if (!k) return bad('This device is not registered for you.', 403);
  let ch; try { ch = cdChallenge(b.response); } catch (e) { return bad('Bad request.'); }
  if (!(await useChallenge(env, ch, u.id))) return bad('That attempt expired. Try again.');
  try { const n = await verifyAssertion({ response: b.response, challenge: ch, ...rp(req, env), key: JSON.parse(k.key), counter: k.counter }); await env.DB.prepare('UPDATE passkeys SET counter=?, last_used=? WHERE id=?').bind(n, Date.now(), k.id).run(); return null; }
  catch (e) { await hit(env, 'pk:' + u.id, 10, 900000); return bad('Biometric check failed: ' + e.message, 401); }
}
export async function userFrom(env, req, kinds) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer /, ''); const c = await readToken(env, t);
  if (!c || !kinds.includes(c.k)) return null;
  const u = await env.DB.prepare('SELECT u.*, s.status AS sstatus, s.name AS school_name, s.settings AS ssettings FROM users u LEFT JOIN schools s ON s.id=u.school_id WHERE u.id=?').bind(c.uid).first();
  return u && u.status === 'active' ? u : null;
}
