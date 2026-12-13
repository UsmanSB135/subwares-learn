import { J, bad, rid, low, str, okPw, newSalt, hashPw, sha256, signToken, sendMail } from './util.js';
import { em, hit, newChallenge, assertBio, pub } from './bio.js';

export const GRADING = [[75, 'A', 4], [70, 'AB', 3.5], [65, 'B', 3.25], [60, 'BC', 3], [55, 'C', 2.75], [50, 'CD', 2.5], [45, 'D', 2.25], [40, 'E', 2], [0, 'F', 0]];
const settings = u => { try { return JSON.parse(u.ssettings || '{}'); } catch (e) { return {}; } };
const scale = u => { const g = settings(u).grading; return Array.isArray(g) && g.length ? g : GRADING; };
export const gradeOf = (g, total) => { for (const r of g.slice().sort((a, b) => b[0] - a[0])) if (total >= r[0]) return { grade: r[1], points: r[2] }; return { grade: 'F', points: 0 }; };
const num = (v, lo, hi) => Math.max(lo, Math.min(hi, +v || 0));
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results || [];
const one = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
const url = s => { s = String(s || '').trim(); return /^https:\/\/[^\s]+$/.test(s) ? s.slice(0, 500) : ''; };

// Which course may this user open? Returns the course row or null.
async function course(env, u, id) {
  const c = await one(env, 'SELECT * FROM courses WHERE id=? AND school_id=?', str(id, 60), u.school_id); if (!c) return null;
  if (u.role === 'admin') return c;
  if (u.role === 'lecturer') return (await one(env, 'SELECT 1 x FROM course_lect WHERE course_id=? AND user_id=?', c.id, u.id)) ? c : null;
  return (await one(env, 'SELECT 1 x FROM enrol WHERE course_id=? AND user_id=?', c.id, u.id)) ? c : null;
}
const teaches = (env, u, id) => u.role === 'admin' ? one(env, 'SELECT * FROM courses WHERE id=? AND school_id=?', id, u.school_id) : u.role === 'lecturer' ? course(env, u, id) : null;

export async function transcript(env, u, userId) {
  const g = scale(u);
  const rows = await all(env, `SELECT c.code, c.title, c.units, c.level, sm.name AS semester, sm.created AS sc, s.ca, s.exam FROM scores s JOIN courses c ON c.id=s.course_id LEFT JOIN semesters sm ON sm.id=c.semester_id WHERE s.user_id=? AND s.released=1 AND c.school_id=? ORDER BY sm.created, c.code`, userId, u.school_id);
  const by = {}; let tu = 0, tp = 0;
  for (const r of rows) { const total = Math.round((r.ca + r.exam) * 10) / 10, gr = gradeOf(g, total), k = r.semester || 'Unassigned'; (by[k] = by[k] || { semester: k, courses: [], units: 0, points: 0 }); by[k].courses.push({ code: r.code, title: r.title, units: r.units, ca: r.ca, exam: r.exam, total, grade: gr.grade, points: gr.points }); by[k].units += r.units; by[k].points += r.units * gr.points; tu += r.units; tp += r.units * gr.points; }
  const sems = Object.values(by).map(s => ({ ...s, gpa: s.units ? Math.round(s.points / s.units * 100) / 100 : 0 }));
  return { semesters: sems, cgpa: tu ? Math.round(tp / tu * 100) / 100 : 0, units: tu };
}

export async function lms(req, env, p, m, b, u, urlObj) {
  const now = Date.now();
  // ---------- platform owner ----------
  if (p === 'owner/setup' && m === 'POST') {
    const n = await one(env, "SELECT COUNT(*) c FROM users WHERE role='owner'"); if (n.c) return bad('Already set up.', 409);
    if (!env.SETUP_CODE || b.code !== env.SETUP_CODE) return bad('Wrong setup code.', 403); if (!em(low(b.email)) || !okPw(b.password)) return bad('Valid email and password (8+) needed.');
    const salt = newSalt(); const id = rid('u_'); await run(env, "INSERT INTO users (id,school_id,role,name,email,pass_hash,salt,created) VALUES (?,'','owner',?,?,?,?,?)", id, str(b.name, 80) || 'Owner', low(b.email), await hashPw(b.password, salt), salt, now);
    return J({ ok: true, token: await signToken(env, { uid: id, k: 'full' }, 86400) });
  }
  if (p === 'owner/login' && m === 'POST') {
    if (await hit(env, 'olog:' + low(b.email), 8, 900000)) return bad('Too many attempts.', 429);
    const o = await one(env, "SELECT * FROM users WHERE role='owner' AND email=?", low(b.email)); if (!o || (await hashPw(String(b.password || ''), o.salt)) !== o.pass_hash) return bad('Wrong details.', 401);
    return J({ ok: true, token: await signToken(env, { uid: o.id, k: 'full' }, 86400), user: pub(o) });
  }
  if (p.startsWith('owner/')) {
    if (!u) return bad('Sign in.', 401); if (u.role !== 'owner') return bad('Owner only.', 403);
    if (p === 'owner/schools') return J({ schools: await all(env, "SELECT s.id,s.code,s.name,s.status,s.created,(SELECT COUNT(*) FROM users WHERE school_id=s.id AND role='student') AS students,(SELECT COUNT(*) FROM users WHERE school_id=s.id AND role='lecturer') AS lecturers,(SELECT email FROM users WHERE school_id=s.id AND role='admin' ORDER BY created LIMIT 1) AS admin_email FROM schools s ORDER BY created DESC") });
    if (p === 'owner/school' && m === 'POST') { if (!['active', 'pending', 'suspended'].includes(b.status)) return bad('Bad status.'); await run(env, 'UPDATE schools SET status=? WHERE id=?', b.status, str(b.id, 60)); return J({ ok: true }); }
    if (p === 'owner/tickets') return J({ tickets: await all(env, 'SELECT t.*, s.name AS school FROM tickets t JOIN schools s ON s.id=t.school_id ORDER BY t.created DESC LIMIT 200') });
    if (p === 'owner/ticket' && m === 'POST') { await run(env, "UPDATE tickets SET reply=?, status='answered' WHERE id=?", str(b.reply, 2000), str(b.id, 60)); return J({ ok: true }); }
    return null;
  }
  // ---------- password reset by email ----------
  if (p === 'auth/forgot' && m === 'POST') {
    const neutral = J({ ok: true, message: 'If that account has an email, a reset link is on its way. Students without email ask their school admin.' });
    if (await hit(env, 'forgot:' + (req.headers.get('cf-connecting-ip') || ''), 5, 3600000)) return neutral;
    const s = await one(env, 'SELECT id FROM schools WHERE code=?', str(b.school, 20).toUpperCase()); const x = s && await one(env, "SELECT id,name,email FROM users WHERE school_id=? AND email=? AND status='active'", s.id, low(b.email));
    if (x) { const tok = rid('') + rid(''); await run(env, 'INSERT INTO resets (id,user_id,token_hash,expires) VALUES (?,?,?,?)', rid('r_'), x.id, await sha256(tok), now + 3600000); await sendMail(env, x.email, 'Reset your Learn password', 'Hello ' + x.name + ',\n\nChoose a new password within one hour:\n' + new URL(req.url).origin + '/#reset=' + tok + '\n\nIf you did not ask, ignore this.'); }
    return neutral;
  }
  if (p === 'auth/reset' && m === 'POST') {
    if (!okPw(b.password)) return bad('Password needs 8 to 100 characters.');
    const r = await one(env, 'SELECT * FROM resets WHERE token_hash=? AND used=0 AND expires>?', await sha256(String(b.token || '')), now); if (!r) return bad('This link is invalid or expired.');
    const salt = newSalt(); await run(env, 'UPDATE users SET pass_hash=?, salt=? WHERE id=?', await hashPw(b.password, salt), salt, r.user_id); await run(env, 'UPDATE resets SET used=1 WHERE id=?', r.id); return J({ ok: true });
  }
  if (!u) return bad('Sign in.', 401);
  if (u.role === 'owner') return bad('Use the owner pages.', 403);
  const S = u.school_id, admin = u.role === 'admin', lect = u.role === 'lecturer' || admin;

  if (p === 'me') { const s = settings(u); return J({ user: { ...pub(u), level: u.level, programme_id: u.programme_id }, school: { name: u.school_name, requireBiometric: s.requireBiometric !== false, grading: scale(u) } }); }
  if (p === 'me/password' && m === 'POST') { const r = await one(env, 'SELECT * FROM users WHERE id=?', u.id); if ((await hashPw(String(b.current || ''), r.salt)) !== r.pass_hash) return bad('Current password is wrong.', 403); if (!okPw(b.password)) return bad('New password needs 8 to 100 characters.'); const salt = newSalt(); await run(env, 'UPDATE users SET pass_hash=?, salt=? WHERE id=?', await hashPw(b.password, salt), salt, u.id); return J({ ok: true }); }

  // ---------- academics (admin) ----------
  if (p === 'academics' && m === 'GET') {
    return J({ depts: await all(env, 'SELECT * FROM depts WHERE school_id=? ORDER BY name', S), programmes: await all(env, 'SELECT * FROM programmes WHERE school_id=? ORDER BY name', S), semesters: await all(env, 'SELECT * FROM semesters WHERE school_id=? ORDER BY created DESC', S),
      courses: await all(env, `SELECT c.*, (SELECT COUNT(*) FROM enrol WHERE course_id=c.id) AS students, (SELECT GROUP_CONCAT(u.name, ', ') FROM course_lect cl JOIN users u ON u.id=cl.user_id WHERE cl.course_id=c.id) AS lecturers, (SELECT MAX(released) FROM scores WHERE course_id=c.id) AS released FROM courses c WHERE c.school_id=? ORDER BY c.code`, S),
      lecturers: await all(env, "SELECT id,name,email FROM users WHERE school_id=? AND role='lecturer' AND status='active' ORDER BY name", S) });
  }
  if (p.startsWith('acad/') && m === 'POST') {
    if (!admin) return bad('Admins only.', 403);
    if (p === 'acad/dept') { const n = str(b.name, 100).trim(); if (!n) return bad('Name needed.'); await run(env, 'INSERT INTO depts (id,school_id,name) VALUES (?,?,?)', rid('d_'), S, n); return J({ ok: true }); }
    if (p === 'acad/programme') { const n = str(b.name, 100).trim(); if (!n) return bad('Name needed.'); await run(env, 'INSERT INTO programmes (id,school_id,dept_id,name,levels) VALUES (?,?,?,?,?)', rid('p_'), S, str(b.dept_id, 60), n, str(b.levels, 60) || 'ND1,ND2'); return J({ ok: true }); }
    if (p === 'acad/semester') { const n = str(b.name, 60).trim(); if (!n) return bad('Name needed.'); if (b.current) await run(env, 'UPDATE semesters SET current=0 WHERE school_id=?', S); await run(env, 'INSERT INTO semesters (id,school_id,name,current,created) VALUES (?,?,?,?,?)', rid('m_'), S, n, b.current ? 1 : 0, now); return J({ ok: true }); }
    if (p === 'acad/course') { const code = str(b.code, 20).trim().toUpperCase(), t = str(b.title, 150).trim(); if (!code || !t) return bad('Code and title needed.'); if (await one(env, 'SELECT 1 x FROM courses WHERE school_id=? AND code=? AND COALESCE(semester_id,\'\')=?', S, code, str(b.semester_id, 60))) return bad('That course code exists for this semester.'); await run(env, 'INSERT INTO courses (id,school_id,code,title,units,dept_id,level,semester_id,created) VALUES (?,?,?,?,?,?,?,?,?)', rid('c_'), S, code, t, num(b.units, 1, 12) || 2, str(b.dept_id, 60), str(b.level, 20), str(b.semester_id, 60), now); return J({ ok: true }); }
    if (p === 'acad/lecturer') { const c = await one(env, 'SELECT id FROM courses WHERE id=? AND school_id=?', str(b.course_id, 60), S), l = await one(env, "SELECT id FROM users WHERE id=? AND school_id=? AND role='lecturer'", str(b.user_id, 60), S); if (!c || !l) return bad('Not found', 404); if (b.on === false) await run(env, 'DELETE FROM course_lect WHERE course_id=? AND user_id=?', c.id, l.id); else await run(env, 'INSERT OR IGNORE INTO course_lect (course_id,user_id) VALUES (?,?)', c.id, l.id); return J({ ok: true }); }
    if (p === 'acad/enrol') {
      const c = await one(env, 'SELECT id FROM courses WHERE id=? AND school_id=?', str(b.course_id, 60), S); if (!c) return bad('Course not found', 404); let n = 0, miss = [];
      if (b.programme_id) { for (const x of await all(env, "SELECT id FROM users WHERE school_id=? AND role='student' AND status='active' AND programme_id=? AND (?='' OR level=?)", S, str(b.programme_id, 60), str(b.level, 20), str(b.level, 20))) { await run(env, 'INSERT OR IGNORE INTO enrol (course_id,user_id) VALUES (?,?)', c.id, x.id); n++; } }
      for (const rn of String(b.reg_nos || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean).slice(0, 1000)) { const x = await one(env, "SELECT id FROM users WHERE school_id=? AND role='student' AND lower(reg_no)=?", S, rn); if (x) { await run(env, 'INSERT OR IGNORE INTO enrol (course_id,user_id) VALUES (?,?)', c.id, x.id); n++; } else miss.push(rn); }
      return J({ ok: true, enrolled: n, notFound: miss });
    }
    if (p === 'acad/unenrol') { await run(env, 'DELETE FROM enrol WHERE course_id=? AND user_id=? AND course_id IN (SELECT id FROM courses WHERE school_id=?)', str(b.course_id, 60), str(b.user_id, 60), S); return J({ ok: true }); }
    if (p === 'acad/release') { const c = await one(env, 'SELECT id FROM courses WHERE id=? AND school_id=?', str(b.course_id, 60), S); if (!c) return bad('Not found', 404); await run(env, 'UPDATE scores SET released=? WHERE course_id=?', b.on === false ? 0 : 1, c.id); return J({ ok: true }); }
    if (p === 'acad/profile') { await run(env, "UPDATE users SET programme_id=?, level=? WHERE id=? AND school_id=? AND role='student'", str(b.programme_id, 60), str(b.level, 20), str(b.id, 60), S); return J({ ok: true }); }
    return null;
  }
  if (p === 'admin/settings' && m === 'POST') { if (!admin) return bad('Admins only.', 403); const s = settings(u); if (b.requireBiometric !== undefined) s.requireBiometric = !!b.requireBiometric; if (Array.isArray(b.grading)) { const g = b.grading.map(r => [num(r[0], 0, 100), str(r[1], 3), num(r[2], 0, 10)]); if (g.length < 2 || !g.some(r => r[0] === 0)) return bad('The scale must include a row starting at 0.'); s.grading = g; } await run(env, 'UPDATE schools SET settings=? WHERE id=?', JSON.stringify(s), S); return J({ ok: true }); }
  if (p === 'admin/users/password' && m === 'POST') { if (!admin) return bad('Admins only.', 403); const pw = okPw(b.password) ? b.password : null; if (!pw) return bad('Password needs 8 to 100 characters.'); const salt = newSalt(); await run(env, "UPDATE users SET pass_hash=?, salt=? WHERE id=? AND school_id=? AND role!='owner'", await hashPw(pw, salt), salt, str(b.id, 60), S); return J({ ok: true }); }
  if (p === 'admin/users/status' && m === 'POST') { if (!admin) return bad('Admins only.', 403); if (b.id === u.id) return bad('You cannot lock yourself.'); await run(env, 'UPDATE users SET status=? WHERE id=? AND school_id=?', b.active === false ? 'locked' : 'active', str(b.id, 60), S); return J({ ok: true }); }
  if (p === 'admin/results' && m === 'GET') { if (!admin) return bad('Admins only.', 403); const c = await course(env, u, urlObj.searchParams.get('course_id')); if (!c) return bad('Not found', 404); return J({ course: c, rows: await all(env, 'SELECT u.id,u.name,u.reg_no,s.ca,s.exam,s.released FROM enrol e JOIN users u ON u.id=e.user_id LEFT JOIN scores s ON s.course_id=e.course_id AND s.user_id=e.user_id WHERE e.course_id=? ORDER BY u.name', c.id), grading: scale(u) }); }

  // ---------- courses ----------
  if (p === 'courses' && m === 'GET') {
    const sql = admin ? 'SELECT c.* FROM courses c WHERE c.school_id=?' : u.role === 'lecturer' ? 'SELECT c.* FROM courses c JOIN course_lect x ON x.course_id=c.id WHERE c.school_id=? AND x.user_id=?' : 'SELECT c.* FROM courses c JOIN enrol x ON x.course_id=c.id WHERE c.school_id=? AND x.user_id=?';
    return J({ courses: await all(env, sql + ' ORDER BY c.code', ...(admin ? [S] : [S, u.id])) });
  }
  if (p === 'course' && m === 'GET') {
    const c = await course(env, u, urlObj.searchParams.get('id')); if (!c) return bad('Course not found', 404); const out = { course: c };
    out.lessons = await all(env, 'SELECT * FROM lessons WHERE course_id=? ORDER BY created', c.id);
    out.notices = await all(env, 'SELECT id,title,body,created FROM notices WHERE school_id=? AND (course_id=? OR course_id IS NULL OR course_id=\'\') ORDER BY created DESC LIMIT 30', S, c.id);
    out.assigns = await all(env, 'SELECT a.*, (SELECT COUNT(*) FROM subs WHERE assign_id=a.id) AS submissions FROM assigns a WHERE a.course_id=? ORDER BY a.created DESC', c.id);
    if (u.role === 'student') { for (const a of out.assigns) a.mine = await one(env, 'SELECT text,link,score,feedback,created FROM subs WHERE assign_id=? AND user_id=?', a.id, u.id); out.quizzes = await all(env, 'SELECT q.id,q.title,q.minutes,q.open,(SELECT submitted FROM attempts WHERE quiz_id=q.id AND user_id=?) AS done,(SELECT score FROM attempts WHERE quiz_id=q.id AND user_id=?) AS score,(SELECT total FROM attempts WHERE quiz_id=q.id AND user_id=?) AS total FROM quizzes q WHERE q.course_id=? ORDER BY q.created DESC', u.id, u.id, u.id, c.id); out.att = await all(env, 'SELECT s.id,s.title,s.opens,s.closes,(SELECT at FROM att WHERE session_id=s.id AND user_id=?) AS mine FROM att_sessions s WHERE s.course_id=? ORDER BY s.opens DESC LIMIT 30', u.id, c.id); }
    else { out.quizzes = await all(env, 'SELECT q.*,(SELECT COUNT(*) FROM qs WHERE quiz_id=q.id) AS questions,(SELECT COUNT(*) FROM attempts WHERE quiz_id=q.id AND submitted IS NOT NULL) AS taken FROM quizzes q WHERE q.course_id=? ORDER BY q.created DESC', c.id); out.att = await all(env, 'SELECT s.*,(SELECT COUNT(*) FROM att WHERE session_id=s.id) AS present FROM att_sessions s WHERE s.course_id=? ORDER BY s.opens DESC LIMIT 30', c.id); out.roster = await all(env, 'SELECT u.id,u.name,u.reg_no,(photo IS NOT NULL) AS has_photo,COALESCE(s.ca,0) AS ca,COALESCE(s.exam,0) AS exam,COALESCE(s.released,0) AS released FROM enrol e JOIN users u ON u.id=e.user_id LEFT JOIN scores s ON s.course_id=e.course_id AND s.user_id=u.id WHERE e.course_id=? ORDER BY u.name', c.id); }
    return J(out);
  }
  if (p === 'lesson' && m === 'POST') { const c = await teaches(env, u, str(b.course_id, 60)); if (!c) return bad('Not allowed', 403); const t = str(b.title, 150).trim(); if (!t) return bad('Title needed.'); await run(env, 'INSERT INTO lessons (id,school_id,course_id,title,body,link,created) VALUES (?,?,?,?,?,?,?)', rid('l_'), S, c.id, t, str(b.body, 20000), url(b.link), now); return J({ ok: true }); }
  if (p === 'lesson/delete' && m === 'POST') { await run(env, 'DELETE FROM lessons WHERE id=? AND course_id IN (SELECT c.id FROM courses c WHERE c.school_id=?) AND (?=1 OR course_id IN (SELECT course_id FROM course_lect WHERE user_id=?))', str(b.id, 60), S, admin ? 1 : 0, u.id); return J({ ok: true }); }
  if (p === 'notice' && m === 'POST') {
    const t = str(b.title, 150).trim(); if (!t || !lect) return bad('Not allowed.', 403); let cid = '';
    if (b.course_id) { const c = await teaches(env, u, str(b.course_id, 60)); if (!c) return bad('Not allowed', 403); cid = c.id; } else if (!admin) return bad('Pick a course.');
    await run(env, 'INSERT INTO notices (id,school_id,course_id,title,body,created,by) VALUES (?,?,?,?,?,?,?)', rid('n_'), S, cid, t, str(b.body, 3000), now, u.id); return J({ ok: true });
  }
  if (p === 'notices' && m === 'GET') return J({ notices: await all(env, `SELECT n.id,n.title,n.body,n.created,c.code FROM notices n LEFT JOIN courses c ON c.id=n.course_id WHERE n.school_id=? AND (n.course_id IS NULL OR n.course_id='' ${admin ? '' : 'OR n.course_id IN (SELECT course_id FROM enrol WHERE user_id=? UNION SELECT course_id FROM course_lect WHERE user_id=?)'}) ORDER BY n.created DESC LIMIT 50`, ...(admin ? [S] : [S, u.id, u.id])) });

  // ---------- assignments ----------
  if (p === 'assign' && m === 'POST') { const c = await teaches(env, u, str(b.course_id, 60)); if (!c) return bad('Not allowed', 403); const t = str(b.title, 150).trim(); if (!t) return bad('Title needed.'); await run(env, 'INSERT INTO assigns (id,school_id,course_id,title,body,due,max,created) VALUES (?,?,?,?,?,?,?,?)', rid('a_'), S, c.id, t, str(b.body, 5000), b.due ? new Date(b.due).getTime() || null : null, num(b.max, 1, 100) || 10, now); return J({ ok: true }); }
  if (p === 'assign/submit' && m === 'POST') {
    if (u.role !== 'student') return bad('Students only.', 403); const a = await one(env, 'SELECT * FROM assigns WHERE id=? AND school_id=?', str(b.assign_id, 60), S); if (!a || !(await course(env, u, a.course_id))) return bad('Not found', 404);
    if (a.due && now > a.due) return bad('The deadline has passed.', 400); if (!str(b.text, 10000).trim() && !url(b.link)) return bad('Write your answer or add a link.');
    const prev = await one(env, 'SELECT score FROM subs WHERE assign_id=? AND user_id=?', a.id, u.id); if (prev && prev.score != null) return bad('Already marked, it can no longer change.');
    await run(env, 'INSERT INTO subs (id,assign_id,user_id,text,link,created) VALUES (?,?,?,?,?,?) ON CONFLICT(assign_id,user_id) DO UPDATE SET text=excluded.text, link=excluded.link, created=excluded.created', rid('b_'), a.id, u.id, str(b.text, 10000), url(b.link), now); return J({ ok: true });
  }
  if (p === 'assign/subs' && m === 'GET') { const a = await one(env, 'SELECT * FROM assigns WHERE id=? AND school_id=?', str(urlObj.searchParams.get('id'), 60), S); if (!a || !(await teaches(env, u, a.course_id))) return bad('Not allowed', 403); return J({ assign: a, subs: await all(env, 'SELECT b.id,b.text,b.link,b.score,b.feedback,b.created,u.name,u.reg_no FROM subs b JOIN users u ON u.id=b.user_id WHERE b.assign_id=? ORDER BY u.name', a.id) }); }
  if (p === 'assign/grade' && m === 'POST') { const s = await one(env, 'SELECT b.id, a.max, a.course_id FROM subs b JOIN assigns a ON a.id=b.assign_id WHERE b.id=? AND a.school_id=?', str(b.sub_id, 60), S); if (!s || !(await teaches(env, u, s.course_id))) return bad('Not allowed', 403); await run(env, 'UPDATE subs SET score=?, feedback=? WHERE id=?', num(b.score, 0, s.max), str(b.feedback, 1000), s.id); return J({ ok: true }); }

  // ---------- quizzes (answers never sent to students) ----------
  if (p === 'quiz' && m === 'POST') {
    const c = await teaches(env, u, str(b.course_id, 60)); if (!c) return bad('Not allowed', 403); const t = str(b.title, 150).trim(), qs = Array.isArray(b.questions) ? b.questions.slice(0, 100) : [];
    if (!t || !qs.length) return bad('A title and at least one question are needed.'); for (const q of qs) { const o = Array.isArray(q.opts) ? q.opts.map(x => str(x, 200).trim()).filter(Boolean) : []; if (!str(q.text, 1000).trim() || o.length < 2 || !(q.ans >= 0 && q.ans < o.length)) return bad('Each question needs text, two or more options and a correct answer.'); q.o = o; }
    const id = rid('z_'); await run(env, 'INSERT INTO quizzes (id,school_id,course_id,title,minutes,open,created) VALUES (?,?,?,?,?,0,?)', id, S, c.id, t, num(b.minutes, 1, 240) || 20, now);
    for (const q of qs) await run(env, 'INSERT INTO qs (id,quiz_id,text,opts,ans,marks) VALUES (?,?,?,?,?,?)', rid('q_'), id, str(q.text, 1000), JSON.stringify(q.o), q.ans | 0, num(q.marks, 1, 20) || 1); return J({ ok: true, id });
  }
  if (p === 'quiz/open' && m === 'POST') { const q = await one(env, 'SELECT * FROM quizzes WHERE id=? AND school_id=?', str(b.id, 60), S); if (!q || !(await teaches(env, u, q.course_id))) return bad('Not allowed', 403); await run(env, 'UPDATE quizzes SET open=? WHERE id=?', b.on === false ? 0 : 1, q.id); return J({ ok: true }); }
  if (p === 'quiz/results' && m === 'GET') { const q = await one(env, 'SELECT * FROM quizzes WHERE id=? AND school_id=?', str(urlObj.searchParams.get('id'), 60), S); if (!q || !(await teaches(env, u, q.course_id))) return bad('Not allowed', 403); return J({ quiz: q, rows: await all(env, 'SELECT u.name,u.reg_no,a.score,a.total,a.submitted FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.quiz_id=? ORDER BY u.name', q.id) }); }
  if (p === 'quiz/start' && m === 'POST') {
    if (u.role !== 'student') return bad('Students only.', 403); const q = await one(env, 'SELECT * FROM quizzes WHERE id=? AND school_id=?', str(b.id, 60), S); if (!q || !(await course(env, u, q.course_id))) return bad('Not found', 404); if (!q.open) return bad('This quiz is not open.');
    let at = await one(env, 'SELECT * FROM attempts WHERE quiz_id=? AND user_id=?', q.id, u.id);
    if (!at) { await run(env, 'INSERT INTO attempts (id,quiz_id,user_id,started) VALUES (?,?,?,?)', rid('t_'), q.id, u.id, now); at = { started: now }; }
    if (at.submitted) return bad('You already submitted this quiz.'); const end = at.started + q.minutes * 60000; if (now > end + 15000) return bad('Your time is over.');
    return J({ title: q.title, deadline: end, questions: (await all(env, 'SELECT id,text,opts,marks FROM qs WHERE quiz_id=?', q.id)).map(x => ({ id: x.id, text: x.text, opts: JSON.parse(x.opts), marks: x.marks })) });
  }
  if (p === 'quiz/submit' && m === 'POST') {
    const q = await one(env, 'SELECT * FROM quizzes WHERE id=? AND school_id=?', str(b.id, 60), S); const at = q && await one(env, 'SELECT * FROM attempts WHERE quiz_id=? AND user_id=?', q.id, u.id); if (!at) return bad('Not started.', 400); if (at.submitted) return bad('Already submitted.');
    const late = now > at.started + q.minutes * 60000 + 15000; let score = 0, total = 0; const ans = b.answers || {};
    for (const x of await all(env, 'SELECT * FROM qs WHERE quiz_id=?', q.id)) { total += x.marks; if (!late && ans[x.id] === x.ans) score += x.marks; }
    await run(env, 'UPDATE attempts SET submitted=?, score=?, total=? WHERE id=?', now, score, total, at.id); return J({ ok: true, score, total, late });
  }

  // ---------- scores and results ----------
  if (p === 'scores' && m === 'POST') {
    const c = await teaches(env, u, str(b.course_id, 60)); if (!c) return bad('Not allowed', 403); let n = 0;
    for (const r of Array.isArray(b.rows) ? b.rows.slice(0, 2000) : []) { const en = await one(env, 'SELECT 1 x FROM enrol WHERE course_id=? AND user_id=?', c.id, str(r.user_id, 60)); if (!en) continue; const rel = await one(env, 'SELECT released FROM scores WHERE course_id=? AND user_id=?', c.id, r.user_id); if (rel && rel.released && !admin) continue; await run(env, 'INSERT INTO scores (course_id,user_id,ca,exam) VALUES (?,?,?,?) ON CONFLICT(course_id,user_id) DO UPDATE SET ca=excluded.ca, exam=excluded.exam', c.id, r.user_id, num(r.ca, 0, 30), num(r.exam, 0, 70)); n++; }
    return J({ ok: true, saved: n });
  }
  if (p === 'results' && m === 'GET') { if (u.role !== 'student') return bad('Students only.', 403); return J(await transcript(env, u, u.id)); }
  if (p === 'transcript' && m === 'GET') { if (!admin) return bad('Admins only.', 403); const t = await one(env, "SELECT id,name,reg_no,level FROM users WHERE id=? AND school_id=? AND role='student'", str(urlObj.searchParams.get('id'), 60), S); if (!t) return bad('Not found', 404); return J({ student: t, school: u.school_name, ...(await transcript(env, u, t.id)) }); }

  // ---------- attendance with biometric check ----------
  if (p === 'att/open' && m === 'POST') { const c = await teaches(env, u, str(b.course_id, 60)); if (!c) return bad('Not allowed', 403); const id = rid('t_'); await run(env, 'INSERT INTO att_sessions (id,school_id,course_id,title,opens,closes,by) VALUES (?,?,?,?,?,?,?)', id, S, c.id, str(b.title, 100) || 'Class', now, now + num(b.minutes, 1, 180) * 60000, u.id); return J({ ok: true, id }); }
  if (p === 'att/report' && m === 'GET') { const s = await one(env, 'SELECT * FROM att_sessions WHERE id=? AND school_id=?', str(urlObj.searchParams.get('id'), 60), S); if (!s || !(await teaches(env, u, s.course_id))) return bad('Not allowed', 403); return J({ session: s, rows: await all(env, 'SELECT u.id,u.name,u.reg_no,a.at FROM enrol e JOIN users u ON u.id=e.user_id LEFT JOIN att a ON a.session_id=? AND a.user_id=u.id WHERE e.course_id=? ORDER BY u.name', s.id, s.course_id) }); }
  if (p === 'att/photo' && m === 'GET') { const s = await one(env, 'SELECT course_id FROM att_sessions WHERE id=? AND school_id=?', str(urlObj.searchParams.get('session'), 60), S); if (!s || !(await teaches(env, u, s.course_id))) return bad('Not allowed', 403); const r = await one(env, 'SELECT u.photo FROM att a JOIN users u ON u.id=a.user_id WHERE a.session_id=? AND a.user_id=?', str(urlObj.searchParams.get('session'), 60), str(urlObj.searchParams.get('user'), 60)); return r && r.photo ? J({ photo: r.photo }) : bad('No photo', 404); }
  if (p === 'att/options' && m === 'POST') {
    if (u.role !== 'student') return bad('Students only.', 403); const s = await one(env, 'SELECT * FROM att_sessions WHERE id=? AND school_id=?', str(b.session_id, 60), S); if (!s || !(await course(env, u, s.course_id))) return bad('Not found', 404); if (now > s.closes) return bad('This attendance is closed.');
    const keys = await all(env, 'SELECT id FROM passkeys WHERE user_id=?', u.id); if (!keys.length) return bad('Register your device first.');
    const rpId = process_rp(req, env); return J({ challenge: await newChallenge(env, u.id), rpId, allowCredentials: keys.map(x => ({ type: 'public-key', id: x.id })), userVerification: 'required', timeout: 60000 });
  }
  if (p === 'att/checkin' && m === 'POST') {
    if (u.role !== 'student') return bad('Students only.', 403); const s = await one(env, 'SELECT * FROM att_sessions WHERE id=? AND school_id=?', str(b.session_id, 60), S); if (!s || !(await course(env, u, s.course_id))) return bad('Not found', 404); if (now > s.closes) return bad('This attendance is closed.');
    const err = await assertBio(env, req, u, b); if (err) return err; await run(env, 'INSERT OR IGNORE INTO att (session_id,user_id,at) VALUES (?,?,?)', s.id, u.id, now); return J({ ok: true });
  }
  // ---------- support tickets to the platform owner ----------
  if (p === 'tickets' && m === 'GET') { if (!admin) return bad('Admins only.', 403); return J({ tickets: await all(env, 'SELECT * FROM tickets WHERE school_id=? ORDER BY created DESC', S) }); }
  if (p === 'ticket' && m === 'POST') { if (!admin) return bad('Admins only.', 403); const t = str(b.subject, 150).trim(), x = str(b.body, 3000).trim(); if (!t || !x) return bad('Subject and message needed.'); await run(env, 'INSERT INTO tickets (id,school_id,subject,body,created) VALUES (?,?,?,?,?)', rid('k_'), S, t, x, now); return J({ ok: true }); }
  return null;
}
const process_rp = (req, env) => env.RP_ID || new URL(req.url).hostname;
