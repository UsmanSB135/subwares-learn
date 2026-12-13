import { J, bad, rid, low, str, okPw, newSalt, hashPw, signToken, readToken } from './util.js';
import { ensureSchema } from './db.js';
import { verifyRegistration, b64u } from './webauthn.js';
import { em, ip, rp, hit, blocked, body, newChallenge, useChallenge, pub, cdChallenge, assertBio, userFrom } from './bio.js';
import { lms } from './lms.js';

const ROLES = ['admin', 'lecturer', 'student'];
export default { async fetch(req, env) { try { await ensureSchema(env); return await handle(req, env); } catch (e) { console.log('ERR', e && e.stack || e); return bad('Something went wrong on our side.', 500); } } };

export async function handle(req, env) {
  const url = new URL(req.url), p = url.pathname.replace(/^\/api\//, '').replace(/\/+$/, ''), m = req.method;
  if (!url.pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(req) : new Response('Not found', { status: 404 });
  const b = m === 'POST' ? await body(req) : {};
  // ---- school sign-up (starts pending; the platform owner approves) ----
  if (p === 'school/signup' && m === 'POST') {
    if (b.website) return J({ ok: true });
    if (await hit(env, 'signup:' + ip(req), 5, 3600000)) return bad('Too many attempts. Try later.', 429);
    const name = str(b.schoolName, 120).trim(), an = str(b.adminName, 80).trim(), e = low(b.email);
    if (!name || !an || !em(e) || !okPw(b.password)) return bad('Fill every field. Password needs 8 or more characters.');
    let code; for (let i = 0; i < 6; i++) { code = name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase().padEnd(3, 'X') + Math.floor(100 + Math.random() * 900); if (!(await env.DB.prepare('SELECT 1 x FROM schools WHERE code=?').bind(code).first())) break; }
    const sid = rid('s_'), salt = newSalt(), now = Date.now();
    await env.DB.prepare('INSERT INTO schools (id,code,name,status,settings,created) VALUES (?,?,?,?,?,?)').bind(sid, code, name, 'pending', JSON.stringify({ requireBiometric: true }), now).run();
    await env.DB.prepare('INSERT INTO users (id,school_id,role,name,email,pass_hash,salt,created) VALUES (?,?,?,?,?,?,?,?)').bind(rid('u_'), sid, 'admin', an, e, await hashPw(b.password, salt), salt, now).run();
    return J({ ok: true, code, status: 'pending' });
  }
  // ---- password step ----
  if (p === 'auth/login' && m === 'POST') {
    const code = str(b.school, 20).toUpperCase().trim(), idf = low(b.identifier), k = 'login:' + code + ':' + idf;
    if (await blocked(env, k, 8) || await blocked(env, 'lip:' + ip(req), 40)) return bad('Too many attempts. Wait 15 minutes.', 429);
    const s = await env.DB.prepare('SELECT * FROM schools WHERE code=?').bind(code).first();
    const u = s && await env.DB.prepare('SELECT * FROM users WHERE school_id=? AND (email=? OR lower(reg_no)=?)').bind(s.id, idf, idf).first();
    if (!u || u.status !== 'active' || (await hashPw(String(b.password || ''), u.salt)) !== u.pass_hash) { await hit(env, k, 8, 900000); await hit(env, 'lip:' + ip(req), 40, 900000); return bad('Wrong details.', 401); }
    if (s.status !== 'active') return bad('This school is not active yet. ' + (s.status === 'pending' ? 'It is waiting for approval.' : 'Contact support.'), 403);
    const keys = (await env.DB.prepare('SELECT COUNT(*) c FROM passkeys WHERE user_id=?').bind(u.id).first()).c, need = (JSON.parse(s.settings || '{}')).requireBiometric !== false;
    if (!need) return J({ step: 'done', token: await signToken(env, { uid: u.id, k: 'full' }, 86400), user: pub(u) });
    return J({ step: keys ? 'verify' : 'enrol', token: await signToken(env, { uid: u.id, k: 'pre' }, 900), user: pub(u) });
  }
  // ---- passkey registration (needs password step done, or a full session to add another device) ----
  if (p === 'passkey/register/options' && m === 'POST') {
    const u = await userFrom(env, req, ['pre', 'full']); if (!u) return bad('Sign in first.', 401);
    const have = (await env.DB.prepare('SELECT id FROM passkeys WHERE user_id=?').bind(u.id).all()).results || [];
    return J({ challenge: await newChallenge(env, u.id), rp: { name: 'Subwares Learn', id: rp(req, env).rpId }, user: { id: b64u(new TextEncoder().encode(u.id)), name: u.email || u.reg_no, displayName: u.name || '' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, attestation: 'none', excludeCredentials: have.map(x => ({ type: 'public-key', id: x.id })), timeout: 120000 });
  }
  if (p === 'passkey/register' && m === 'POST') {
    const u = await userFrom(env, req, ['pre', 'full']); if (!u) return bad('Sign in first.', 401);
    let cc; try { cc = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(String(b.response.clientDataJSON).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b.response.clientDataJSON.length / 4) * 4, '=')), c => c.charCodeAt(0)))); } catch (e) { return bad('Bad request.'); }
    if (!(await useChallenge(env, cc.challenge, u.id))) return bad('That attempt expired. Try again.');
    let r; try { r = await verifyRegistration({ response: b.response, challenge: cc.challenge, ...rp(req, env) }); } catch (e) { return bad(e.message); }
    if (u.role !== 'admin' && !u.photo) { const ph = String(b.photo || ''); if (!/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(ph) || ph.length > 220000) return bad('A clear photo of you is required (small file).'); await env.DB.prepare('UPDATE users SET photo=? WHERE id=?').bind(ph, u.id).run(); }
    await env.DB.prepare('INSERT INTO passkeys (id,user_id,key,counter,label,created) VALUES (?,?,?,?,?,?)').bind(r.id, u.id, JSON.stringify(r.key), r.counter, str(b.label, 60) || 'My device', Date.now()).run();
    return J({ ok: true, token: await signToken(env, { uid: u.id, k: 'full' }, 86400), user: pub(u) });
  }
  // ---- passkey sign-in step ----
  if (p === 'passkey/verify/options' && m === 'POST') {
    const u = await userFrom(env, req, ['pre']); if (!u) return bad('Sign in first.', 401);
    const keys = (await env.DB.prepare('SELECT id FROM passkeys WHERE user_id=?').bind(u.id).all()).results || [];
    return J({ challenge: await newChallenge(env, u.id), rpId: rp(req, env).rpId, allowCredentials: keys.map(x => ({ type: 'public-key', id: x.id })), userVerification: 'required', timeout: 120000 });
  }
  if (p === 'passkey/verify' && m === 'POST') {
    const u = await userFrom(env, req, ['pre']); if (!u) return bad('Sign in first.', 401);
    const err = await assertBio(env, req, u, b); if (err) return err;
    return J({ ok: true, token: await signToken(env, { uid: u.id, k: 'full' }, 86400), user: pub(u) });
  }
  
  // ---- school admin: people ----
  if (p === 'admin/users' && m === 'POST') {
    const a = await userFrom(env, req, ['full']); if (!a || a.role !== 'admin') return bad('Admins only.', 403);
    const list = Array.isArray(b.users) ? b.users.slice(0, 500) : [b], out = [];
    for (const x of list) {
      const role = ROLES.includes(x.role) && x.role !== 'admin' ? x.role : 'student', reg = str(x.reg_no, 40).trim(), e = low(x.email), nm = str(x.name, 100).trim(); if (!nm || (!reg && !em(e))) { out.push({ name: nm, error: 'Name and a reg number or email are needed' }); continue; }
      const pw = okPw(x.password) ? x.password : 'Ch' + Math.random().toString(36).slice(2, 10) + '7', salt = newSalt();
      try { await env.DB.prepare('INSERT INTO users (id,school_id,role,reg_no,name,email,phone,pass_hash,salt,created) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(rid('u_'), a.school_id, role, reg || null, nm, em(e) ? e : null, str(x.phone, 30), await hashPw(pw, salt), salt, Date.now()).run(); out.push({ name: nm, reg_no: reg, email: e, password: pw }); } catch (er) { out.push({ name: nm, error: 'Already exists' }); }
    }
    return J({ ok: true, results: out });
  }
  if (p === 'admin/users/reset-passkeys' && m === 'POST') { const a = await userFrom(env, req, ['full']); if (!a || a.role !== 'admin') return bad('Admins only.', 403); const t = await env.DB.prepare('SELECT id FROM users WHERE id=? AND school_id=?').bind(str(b.id, 60), a.school_id).first(); if (!t) return bad('Not found', 404); await env.DB.prepare('DELETE FROM passkeys WHERE user_id=?').bind(t.id).run(); return J({ ok: true }); }
  if (p === 'admin/users' && m === 'GET') { const a = await userFrom(env, req, ['full']); if (!a || a.role !== 'admin') return bad('Admins only.', 403); const rows = (await env.DB.prepare('SELECT id,role,reg_no,name,email,phone,status,(photo IS NOT NULL) AS has_photo,(SELECT COUNT(*) FROM passkeys WHERE user_id=users.id) AS devices FROM users WHERE school_id=? ORDER BY role,name').bind(a.school_id).all()).results || []; return J({ users: rows }); }
  if (p.startsWith('admin/photo/') && m === 'GET') { const a = await userFrom(env, req, ['full']); if (!a || a.role !== 'admin') return bad('Admins only.', 403); const r = await env.DB.prepare('SELECT photo FROM users WHERE id=? AND school_id=?').bind(p.slice(12), a.school_id).first(); return r && r.photo ? J({ photo: r.photo }) : bad('No photo', 404); }
  // everything else needs a fully signed-in user (password and biometric)
  const u = await userFrom(env, req, ['full']);
  if (!u && !p.startsWith('owner/') && p !== 'auth/forgot' && p !== 'auth/reset') return bad('Sign in.', 401);
  const r = await lms(req, env, p, m, b, u, url); return r || bad('Not found', 404);
}
