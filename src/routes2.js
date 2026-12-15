// Accounts and platform: password reset, email verification, school applications,
// the platform owner's overview, school people management and school settings.

import { add, first, all, run, isManager, need, shareUrl, publicSchool, parseDesign, cleanDesign } from './core.js';
import {
  json, fail, readBody, clean, normEmail, isEmail, isHexColor, slugify, uid, escHtml,
  hashPassword, verifyPassword, randomToken, sha256, allow, clientIp, audit, sendMail, notify, readBigBody,
} from './lib.js';

const siteUrl = (c) => (c.env.SITE_URL || c.url.origin).replace(/\/$/, '');
const slugBase = (c) => (c.school ? `${siteUrl(c)}/s/${c.school.slug}` : siteUrl(c));

async function issueToken(c, userId, purpose, hours) {
  const token = randomToken(32);
  await run(c, 'DELETE FROM password_tokens WHERE user_id=? AND purpose=?', userId, purpose);
  await run(c, 'INSERT INTO password_tokens(token_hash,user_id,purpose,expires_at) VALUES(?,?,?,?)',
    await sha256(token), userId, purpose, new Date(Date.now() + hours * 3600000).toISOString());
  return token;
}
export async function sendResetEmail(c, user, intro, base) {
  const token = await issueToken(c, user.id, 'reset', 1);
  return sendMail(c.env, {
    to: user.email, subject: 'Reset your Subwares Learn password',
    text: `${intro || 'We received a request to reset your password.'}\n\nThis link works for one hour. If you did not ask for it, you can ignore this email: your password will not change.`,
    linkUrl: `${base || siteUrl(c) + '/'}#reset=${token}`, linkLabel: 'Choose a new password',
  });
}

// ---------- forgot / reset / change password ----------
add('POST', '/api/auth/forgot', async (c) => {
  const d = await readBody(c.req);
  const email = normEmail(d.email);
  const same = { message: 'If an account exists for that email address, a reset link has been sent from no-reply@subwares.com. It works for one hour. Check your spam folder too.' };
  if (!isEmail(email)) return json(same);
  if (!(await allow(c.env, 'forgot-ip:' + clientIp(c.req), 8, 3600000)) || !(await allow(c.env, 'forgot:' + email, 3, 3600000)))
    return fail('Too many reset requests. Please wait an hour and try again.', 429);
  const u = await first(c, "SELECT id,email FROM users WHERE email=? AND status='active'", email);
  if (u) { await sendResetEmail(c, u, null, slugBase(c)); await audit(c.env, c.school?.id, u.id, 'password.reset.requested', 'user', u.id); }
  return json(same);
});

add('POST', '/api/auth/reset', async (c) => {
  const d = await readBody(c.req);
  const token = String(d.token || ''), password = String(d.password || '');
  if (!(await allow(c.env, 'reset-ip:' + clientIp(c.req), 15, 3600000))) return fail('Too many attempts. Try again later.', 429);
  if (password.length < 10) return fail('Use a password of at least 10 characters.');
  const row = await first(c, "SELECT user_id FROM password_tokens WHERE token_hash=? AND purpose='reset' AND used=0 AND expires_at>?",
    await sha256(token), new Date().toISOString());
  if (!row) return fail('This reset link is invalid or has expired. Request a new one.', 400);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash=?,email_verified=1 WHERE id=?').bind(await hashPassword(password), row.user_id),
    c.env.DB.prepare('UPDATE password_tokens SET used=1 WHERE token_hash=?').bind(await sha256(token)),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(row.user_id), // sign out every device
  ]);
  await audit(c.env, c.school?.id, row.user_id, 'password.reset.done', 'user', row.user_id);
  return json({ message: 'Password changed. You can sign in now.' });
});

add('POST', '/api/auth/password', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const u = await first(c, 'SELECT password_hash FROM users WHERE id=?', c.user.id);
  if (!(await verifyPassword(String(d.current || ''), u.password_hash))) return fail('Your current password is not correct.', 403);
  if (String(d.password || '').length < 10) return fail('Use a new password of at least 10 characters.');
  await run(c, 'UPDATE users SET password_hash=? WHERE id=?', await hashPassword(String(d.password)), c.user.id);
  return json({ message: 'Password changed.' });
});

add('PATCH', '/api/auth/profile', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const name = clean(d.full_name, 120);
  if (!name) return fail('Enter your name.');
  await run(c, 'UPDATE users SET full_name=? WHERE id=?', name, c.user.id);
  return json({ message: 'Profile saved.' });
});

add('POST', '/api/auth/verify-email', async (c) => {
  const d = await readBody(c.req);
  const row = await first(c, "SELECT user_id FROM password_tokens WHERE token_hash=? AND purpose='verify' AND used=0 AND expires_at>?",
    await sha256(String(d.token || '')), new Date().toISOString());
  if (!row) return fail('This verification link is invalid or has expired.', 400);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET email_verified=1 WHERE id=?').bind(row.user_id),
    c.env.DB.prepare('UPDATE password_tokens SET used=1 WHERE token_hash=?').bind(await sha256(String(d.token))),
  ]);
  return json({ message: 'Email address confirmed. Thank you.' });
});

add('POST', '/api/auth/resend-verification', async (c) => {
  const g = need.user(c); if (g) return g;
  if (!(await allow(c.env, 'verify:' + c.user.id, 3, 3600000))) return fail('Please wait before asking again.', 429);
  const token = await issueToken(c, c.user.id, 'verify', 72);
  await sendMail(c.env, { to: c.user.email, subject: 'Confirm your email address', text: 'Please confirm your email address so we can reach you about your courses.', linkUrl: `${siteUrl(c)}/#verify=${token}`, linkLabel: 'Confirm my email' });
  return json({ message: 'Confirmation email sent.' });
});

// Which schools does the signed-in person belong to?
add('GET', '/api/me/schools', async (c) => {
  const g = need.user(c); if (g) return g;
  const rows = c.user.role === 'owner'
    ? await all(c, "SELECT id,name,slug,status,'owner' AS school_role FROM schools ORDER BY name")
    : await all(c, `SELECT s.id,s.name,s.slug,s.status,m.school_role FROM school_memberships m JOIN schools s ON s.id=m.school_id
                     WHERE m.user_id=? AND m.status IN ('active','pending') ORDER BY s.name`, c.user.id);
  return json({ schools: rows });
});

// ---------- the platform landing page (learn.subwares.com) ----------
add('GET', '/api/platform/public', async (c) => {
  const schools = await all(c, "SELECT name,slug,description,brand_color,design_json,(logo_data IS NOT NULL) AS has_logo FROM schools WHERE status='active' ORDER BY name");
  return json({
    app_name: c.env.APP_NAME || 'Subwares Learn', main_site: c.env.MAIN_SITE_URL || 'https://subwares.com',
    contact_email: c.env.CONTACT_EMAIL || 'info@subwares.com',
    home_school: c.env.DEFAULT_SCHOOL_SLUG || 'subwares-solutions', schools,
    design: parseDesign((await first(c, "SELECT value FROM platform_settings WHERE key='design'"))?.value), has_logo: !!(await first(c, "SELECT 1 x FROM platform_settings WHERE key='logo'")),
  });
});

add('POST', '/api/schools/apply', async (c) => {
  if (!(await allow(c.env, 'apply:' + clientIp(c.req), 4, 3600000))) return fail('Too many applications from this connection. Try again later.', 429);
  const d = await readBody(c.req);
  if (d.website) return json({ message: 'Application received.' }, 201); // honeypot
  const name = clean(d.school_name, 120), admin = clean(d.admin_name, 120), email = normEmail(d.email), password = String(d.password || '');
  if (!name || !admin || !isEmail(email)) return fail('Enter the school name, your name and a valid email address.');
  let user = await first(c, 'SELECT id,password_hash,full_name FROM users WHERE email=?', email);
  if (user) {
    if (!(await verifyPassword(password, user.password_hash))) return fail('An account with that email already exists. Enter that account\'s password to continue, or use a different email.', 409);
  } else if (password.length < 10) return fail('Use a password of at least 10 characters.');
  let slug = slugify(name) || 'school';
  for (let i = 2; await first(c, 'SELECT 1 x FROM schools WHERE slug=?', slug); i++) slug = `${slugify(name) || 'school'}-${i}`;
  const sid = uid(), uidv = user ? user.id : uid();
  const stmts = [
    c.env.DB.prepare("INSERT INTO schools(id,name,slug,description,status,contact_email) VALUES(?,?,?,?, 'pending', ?)")
      .bind(sid, name, slug, clean(d.description, 500), email),
    c.env.DB.prepare("INSERT OR IGNORE INTO pages(school_id,slug,title,body) VALUES(?,?,?,?)").bind(sid, 'about', 'About ' + name, `${name} learning portal.`),
    c.env.DB.prepare("INSERT OR IGNORE INTO pages(school_id,slug,title,body) VALUES(?,?,?,?)").bind(sid, 'contact', 'Contact Us', `For enquiries, email ${email} or use the form below.`),
  ];
  if (!user) stmts.unshift(c.env.DB.prepare("INSERT INTO users(id,full_name,email,password_hash,role) VALUES(?,?,?,?,'student')").bind(uidv, admin, email, await hashPassword(password)));
  stmts.push(c.env.DB.prepare("INSERT INTO school_memberships(id,school_id,user_id,school_role,status) VALUES(?,?,?,'school_admin','active')").bind(uid(), sid, uidv));
  await c.env.DB.batch(stmts);
  await audit(c.env, sid, uidv, 'school.applied', 'school', sid, slug);
  await sendMail(c.env, { to: c.env.OWNER_EMAIL, subject: 'New school application: ' + name, text: `${admin} (${email}) applied for "${name}".\nSchool link: ${siteUrl(c)}/s/${slug}\n\nSign in as the platform owner to approve it.`, linkUrl: siteUrl(c), linkLabel: 'Open Subwares Learn' });
  await sendMail(c.env, { to: email, subject: 'We received your school application', text: `Thank you for applying to use Subwares Learn for ${name}.\n\nYour school link will be:\n${siteUrl(c)}/s/${slug}\n\nWe will review the application and email you as soon as it is approved.` });
  return json({ message: 'Application received.', slug, share_url: shareUrl(c, slug) }, 201);
});

// ---------- platform owner ----------
add('GET', '/api/platform/overview', async (c) => {
  const g = need.owner(c); if (g) return g;
  const n = async (sql, ...a) => (await first(c, sql, ...a)).n;
  const day = (col, table, extra = '') => all(c, `SELECT substr(${col},1,10) AS d, COUNT(*) AS n FROM ${table} WHERE ${col}>=? ${extra} GROUP BY d ORDER BY d`, new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  return json({
    schools: { active: await n("SELECT COUNT(*) n FROM schools WHERE status='active'"), pending: await n("SELECT COUNT(*) n FROM schools WHERE status='pending'"), suspended: await n("SELECT COUNT(*) n FROM schools WHERE status='suspended'") },
    users: await n('SELECT COUNT(*) n FROM users'), students: await n("SELECT COUNT(*) n FROM school_memberships WHERE school_role='student' AND status='active'"),
    instructors: await n("SELECT COUNT(*) n FROM school_memberships WHERE school_role='instructor' AND status='active'"),
    courses: await n('SELECT COUNT(*) n FROM courses'), enrolments: await n("SELECT COUNT(*) n FROM enrollments WHERE status='approved'"),
    certificates: await n("SELECT COUNT(*) n FROM certificates WHERE status='issued'"), submissions: await n('SELECT COUNT(*) n FROM submissions'),
    signups: await day('created_at', 'users'), applications: await day('created_at', 'schools'),
    recent: await all(c, `SELECT a.created_at,a.action,a.details,s.name AS school,u.full_name AS actor FROM audit_logs a
                          LEFT JOIN schools s ON s.id=a.school_id LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 25`),
  });
});

add('GET', '/api/platform/schools/:id', async (c) => {
  const g = need.owner(c); if (g) return g;
  const s = await first(c, 'SELECT * FROM schools WHERE id=?', c.params.id);
  if (!s) return fail('School not found.', 404);
  const n = async (sql) => (await first(c, sql, s.id)).n;
  return json({
    school: { ...s, share_url: shareUrl(c, s.slug) },
    counts: { students: await n("SELECT COUNT(*) n FROM school_memberships WHERE school_id=? AND school_role='student' AND status='active'"), instructors: await n("SELECT COUNT(*) n FROM school_memberships WHERE school_id=? AND school_role='instructor' AND status='active'"), courses: await n('SELECT COUNT(*) n FROM courses WHERE school_id=?'), enrolments: await n("SELECT COUNT(*) n FROM enrollments WHERE school_id=? AND status='approved'"), certificates: await n("SELECT COUNT(*) n FROM certificates WHERE school_id=? AND status='issued'"), submissions: await n('SELECT COUNT(*) n FROM submissions WHERE school_id=?') },
    admins: await all(c, `SELECT u.id,u.full_name,u.email,u.status FROM school_memberships m JOIN users u ON u.id=m.user_id WHERE m.school_id=? AND m.school_role='school_admin' ORDER BY u.full_name`, s.id),
    activity: await all(c, `SELECT a.created_at,a.action,a.details,u.full_name AS actor FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE a.school_id=? ORDER BY a.created_at DESC LIMIT 25`, s.id),
  });
});

add('PATCH', '/api/platform/schools/:id/settings', async (c) => {
  const g = need.owner(c); if (g) return g;
  const d = await readBody(c.req);
  const s = await first(c, 'SELECT * FROM schools WHERE id=?', c.params.id);
  if (!s) return fail('School not found.', 404);
  const limit = d.student_limit === '' || d.student_limit == null ? null : Math.max(0, Math.floor(Number(d.student_limit) || 0)) || null;
  await run(c, 'UPDATE schools SET name=?,student_limit=?,notes=? WHERE id=?', clean(d.name, 120) || s.name, limit, clean(d.notes, 1000), s.id);
  await audit(c.env, s.id, c.user.id, 'school.settings', 'school', s.id);
  return json({ message: 'Saved.' });
});

add('GET', '/api/platform/users', async (c) => {
  const g = need.owner(c); if (g) return g;
  const q = '%' + clean(c.url.searchParams.get('q'), 80).toLowerCase() + '%';
  const rows = await all(c, `SELECT id,full_name,email,role,status,email_verified,created_at FROM users
                              WHERE lower(email) LIKE ? OR lower(full_name) LIKE ? ORDER BY created_at DESC LIMIT 60`, q, q);
  return json({ users: rows });
});
add('PATCH', '/api/platform/users/:id', async (c) => {
  const g = need.owner(c); if (g) return g;
  const d = await readBody(c.req);
  const u = await first(c, 'SELECT id,role FROM users WHERE id=?', c.params.id);
  if (!u) return fail('User not found.', 404);
  if (u.role === 'owner') return fail('The owner account cannot be changed here.', 403);
  if (!['active', 'suspended'].includes(d.status)) return fail('Status must be active or suspended.');
  await run(c, 'UPDATE users SET status=? WHERE id=?', d.status, u.id);
  if (d.status === 'suspended') await run(c, 'DELETE FROM sessions WHERE user_id=?', u.id);
  await audit(c.env, null, c.user.id, 'user.' + d.status, 'user', u.id);
  return json({ message: 'Saved.' });
});
add('POST', '/api/platform/users/:id/reset-link', async (c) => {
  const g = need.owner(c); if (g) return g;
  const u = await first(c, 'SELECT id,email FROM users WHERE id=?', c.params.id);
  if (!u) return fail('User not found.', 404);
  const ok = await sendResetEmail(c, u, 'The Subwares Learn team sent you a password reset link.', siteUrl(c));
  await audit(c.env, null, c.user.id, 'user.reset-link', 'user', u.id);
  return json({ message: ok ? 'Reset link emailed.' : 'Email could not be sent (check RESEND_API_KEY). Ask the person to use Forgot password.' });
});

// ---------- school settings and people ----------
add('PATCH', '/api/school', async (c) => {
  const g = need.manager(c); if (g) return g;
  if (!c.school) return fail('Open a school first.', 400);
  const d = await readBody(c.req);
  const s = c.school;
  const email = clean(d.contact_email, 254).toLowerCase();
  if (email && !isEmail(email)) return fail('Enter a valid contact email.');
  const logo = clean(d.logo_url, 500);
  await run(c, 'UPDATE schools SET name=?,description=?,brand_color=?,contact_email=?,logo_url=? WHERE id=?',
    clean(d.name, 120) || s.name, d.description !== undefined ? clean(d.description, 500) : s.description,
    isHexColor(d.brand_color) ? d.brand_color : s.brand_color, email || s.contact_email,
    /^https:\/\//i.test(logo) ? logo : (d.logo_url === '' ? '' : s.logo_url), s.id);
  await audit(c.env, s.id, c.user.id, 'school.updated', 'school', s.id);
  return json({ message: 'School settings saved.' });
});

add('GET', '/api/school/people', async (c) => {
  const g = need.manager(c); if (g) return g;
  const rows = await all(c, `SELECT u.id,u.full_name,u.email,u.status AS account_status,u.email_verified,m.school_role,m.status,m.created_at
                               FROM school_memberships m JOIN users u ON u.id=m.user_id WHERE m.school_id=? ORDER BY m.school_role,u.full_name`, c.school.id);
  return json({ people: rows, limit: c.school.student_limit || null });
});

async function studentRoom(c) {
  if (!c.school.student_limit) return true;
  const n = (await first(c, "SELECT COUNT(*) n FROM school_memberships WHERE school_id=? AND school_role='student' AND status='active'", c.school.id)).n;
  return n < c.school.student_limit;
}
add('PATCH', '/api/school/people/:id', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  const m = await first(c, 'SELECT * FROM school_memberships WHERE school_id=? AND user_id=?', c.school.id, c.params.id);
  if (!m) return fail('Person not found in this school.', 404);
  if (c.params.id === c.user.id) return fail('You cannot change your own role here.', 400);
  const role = ['student', 'instructor', 'school_admin'].includes(d.school_role) ? d.school_role : m.school_role;
  if (role === 'school_admin' && c.access.role !== 'owner' && m.school_role !== 'school_admin') { /* admins may add admins */ }
  const status = ['active', 'suspended', 'removed'].includes(d.status) ? d.status : m.status;
  await run(c, 'UPDATE school_memberships SET school_role=?,status=? WHERE id=?', role, status, m.id);
  await audit(c.env, c.school.id, c.user.id, 'member.updated', 'user', c.params.id, `${role}/${status}`);
  return json({ message: 'Saved.' });
});

// Add people one by one or from a CSV. New people receive an email to set their own password.
add('POST', '/api/school/people/import', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  const rows = Array.isArray(d.rows) ? d.rows.slice(0, 300) : [];
  if (!rows.length) return fail('No rows to import.');
  const results = [];
  for (const r of rows) {
    const name = clean(r.name, 120), email = normEmail(r.email);
    const role = ['student', 'instructor', 'school_admin'].includes(r.role) ? r.role : 'student';
    if (!name || !isEmail(email)) { results.push({ email: r.email || '', ok: false, reason: 'Needs a name and a valid email.' }); continue; }
    if (role === 'student' && !(await studentRoom(c))) { results.push({ email, ok: false, reason: 'Student limit for your plan reached.' }); continue; }
    let u = await first(c, 'SELECT id,email FROM users WHERE email=?', email), created = false;
    if (!u) {
      const id = uid();
      await run(c, "INSERT INTO users(id,full_name,email,password_hash,role) VALUES(?,?,?,?,'student')", id, name, email, await hashPassword(randomToken(18)));
      u = { id, email }; created = true;
    }
    await run(c, `INSERT INTO school_memberships(id,school_id,user_id,school_role,status) VALUES(?,?,?,?, 'active')
                  ON CONFLICT(school_id,user_id) DO UPDATE SET school_role=excluded.school_role,status='active'`, uid(), c.school.id, u.id, role);
    if (created) await sendResetEmail(c, u, `${c.user.full_name} added you to ${c.school.name} on Subwares Learn. Choose your password to sign in.`, slugBase(c));
    else await notify(c.env, { userId: u.id, schoolId: c.school.id, title: `You were added to ${c.school.name}`, link: `/s/${c.school.slug}`, email: true });
    results.push({ email, ok: true, created });
  }
  await audit(c.env, c.school.id, c.user.id, 'people.imported', 'school', c.school.id, String(results.filter((x) => x.ok).length));
  return json({ results, mail: !!c.env.RESEND_API_KEY });
});

// ---------- pages: edit any page, add new ones ----------
add('PUT', '/api/school/pages/:slug', async (c) => {
  const g = need.manager(c); if (g) return g;
  const slug = slugify(c.params.slug);
  if (!slug || slug.length > 40) return fail('Page address must use letters, numbers and hyphens.');
  const d = await readBody(c.req);
  await run(c,
    `INSERT INTO pages(school_id,slug,title,body,updated_by,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)
     ON CONFLICT(school_id,slug) DO UPDATE SET title=excluded.title,body=excluded.body,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP`,
    c.school.id, slug, clean(d.title, 160) || slug, clean(d.body, 12000), c.user.id);
  return json({ message: 'Page saved.' });
});
add('DELETE', '/api/school/pages/:slug', async (c) => {
  const g = need.manager(c); if (g) return g;
  if (['about', 'contact', 'home'].includes(c.params.slug)) return fail('The About, Contact and Home pages cannot be deleted.', 400);
  await run(c, 'DELETE FROM pages WHERE school_id=? AND slug=?', c.school.id, c.params.slug);
  return json({ message: 'Page deleted.' });
});

// ---------- notifications ----------
add('GET', '/api/notifications', async (c) => {
  const g = need.user(c); if (g) return g;
  const rows = await all(c, 'SELECT id,title,body,link,read,created_at FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 40', c.user.id);
  return json({ notifications: rows, unread: rows.filter((r) => !r.read).length });
});
add('POST', '/api/notifications/read', async (c) => {
  const g = need.user(c); if (g) return g;
  await run(c, 'UPDATE notifications SET read=1 WHERE user_id=?', c.user.id);
  return json({ ok: true });
});

// ---------- enquiries (read by school administrators) ----------
add('GET', '/api/school/enquiries', async (c) => {
  const g = need.manager(c); if (g) return g;
  return json({ enquiries: await all(c, 'SELECT id,name,email,message,status,created_at FROM enquiries WHERE school_id=? ORDER BY created_at DESC LIMIT 100', c.school.id) });
});


// ---------- design: schools and the platform owner can style their own pages ----------
const LOGO_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
function readLogo(d) {
  if (!d.logo) return null;
  const name = String(d.logo.name || '').toLowerCase(), ext = name.split('.').pop(), data = String(d.logo.data || '');
  if (!LOGO_TYPES[ext] || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new Error('bad');
  if (Math.floor(data.length * 3 / 4) > 400000) throw new Error('big');
  return { mime: LOGO_TYPES[ext], data };
}
const logoErr = (x) => (x.message === 'big' ? fail('The logo must be under 400 KB. Use a smaller PNG, JPG or WebP.', 413) : fail('Use a PNG, JPG or WebP logo.'));
const serveLogo = (mime, data) => {
  const bin = atob(data), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new Response(b, { headers: { 'content-type': mime, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff' } });
};
add('PUT', '/api/school/design', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBigBody(c.req, 700000);
  if (d.__toobig) return fail('The logo must be under 400 KB.', 413);
  let logo; try { logo = readLogo(d); } catch (x) { return logoErr(x); }
  const design = cleanDesign(d, parseDesign(c.school.design_json, c.school.brand_color));
  await run(c, 'UPDATE schools SET design_json=?,brand_color=? WHERE id=?', JSON.stringify(design), design.accent, c.school.id);
  if (logo) await run(c, 'UPDATE schools SET logo_data=?,logo_mime=? WHERE id=?', logo.data, logo.mime, c.school.id);
  if (d.remove_logo) await run(c, 'UPDATE schools SET logo_data=NULL,logo_mime=NULL WHERE id=?', c.school.id);
  await audit(c.env, c.school.id, c.user.id, 'school.design', 'school', c.school.id);
  return json({ message: 'Design saved.' });
});
add('GET', '/api/school-logo', async (c) => {
  const slug = clean(c.url.searchParams.get('s'), 80);
  const r = await first(c, "SELECT logo_data,logo_mime FROM schools WHERE slug=? AND status IN ('active')", slug);
  if (!r || !r.logo_data) return fail('No logo.', 404);
  return serveLogo(r.logo_mime, r.logo_data);
});
add('PUT', '/api/platform/design', async (c) => {
  const g = need.owner(c); if (g) return g;
  const d = await readBigBody(c.req, 700000);
  if (d.__toobig) return fail('The logo must be under 400 KB.', 413);
  let logo; try { logo = readLogo(d); } catch (x) { return logoErr(x); }
  const prev = parseDesign((await first(c, "SELECT value FROM platform_settings WHERE key='design'"))?.value);
  const design = cleanDesign(d, prev);
  await run(c, "INSERT INTO platform_settings(key,value) VALUES('design',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=datetime('now')", JSON.stringify(design));
  if (logo) await run(c, "INSERT INTO platform_settings(key,value) VALUES('logo',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", logo.mime + '|' + logo.data);
  if (d.remove_logo) await run(c, "DELETE FROM platform_settings WHERE key='logo'");
  await audit(c.env, null, c.user.id, 'platform.design', 'platform', 'design');
  return json({ message: 'Platform design saved.' });
});
add('GET', '/api/platform-logo', async (c) => {
  const r = await first(c, "SELECT value FROM platform_settings WHERE key='logo'");
  if (!r) return fail('No logo.', 404);
  const i = r.value.indexOf('|');
  return serveLogo(r.value.slice(0, i), r.value.slice(i + 1));
});
