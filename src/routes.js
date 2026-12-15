// All API routes. Every query that touches school data is scoped by c.school.id,
// and every permission is derived from c.access (see worker.js -> loadAccess).

import { routes, add, dispatch, first, all, run, isManager, need, shareUrl, publicSchool, courseInSchool, canTeach, safeUrl } from './core.js';
import {
  json, fail, readBody, clean, normEmail, isEmail, isHexColor, slugify, uid,
  hashPassword, verifyPassword, burnPasswordTime, safeEqual,
  createSession, sessionCookie, clearCookie, readCookie, COOKIE_NAME, sha256, randomToken,
  allow, clientIp, audit, sendMail, notify,
} from './lib.js';
import './routes2.js';
import './routes3.js';

const ownerExists = async (c) => !!(await first(c, "SELECT 1 AS x FROM users WHERE role='owner' LIMIT 1"));
export const setupAvailable = async (env) => {
  if (!env.BOOTSTRAP_TOKEN) return false;
  return !(await env.DB.prepare("SELECT 1 AS x FROM users WHERE role='owner' LIMIT 1").first());
};


const seedPages = (c, schoolId, name, contactEmail) => [
  c.env.DB.prepare('INSERT OR IGNORE INTO pages(school_id,slug,title,body) VALUES(?,?,?,?)')
    .bind(schoolId, 'about', 'About ' + name, `${name} learning portal.`),
  c.env.DB.prepare('INSERT OR IGNORE INTO pages(school_id,slug,title,body) VALUES(?,?,?,?)')
    .bind(schoolId, 'contact', 'Contact Us', `For enquiries, email ${contactEmail || c.env.CONTACT_EMAIL || 'info@subwares.com'} or use the form below.`),
];

// ======================================================================
// Public / configuration
// ======================================================================
add('GET', '/api/health', async (c) => json({ ok: true, app: c.env.APP_NAME || 'Subwares Learn' }));

add('GET', '/api/config', async (c) => {
  const pages = await all(c, 'SELECT slug,title,body FROM pages WHERE school_id=?', c.school.id);
  return json({
    app_name: c.env.APP_NAME || 'Subwares Learn',
    main_site: c.env.MAIN_SITE_URL || 'https://subwares.com',
    contact_email: c.env.CONTACT_EMAIL || 'info@subwares.com',
    is_default_school: c.school.slug === (c.env.DEFAULT_SCHOOL_SLUG || 'subwares-solutions'),
    school: publicSchool(c.school),
    pages: Object.fromEntries(pages.map((p) => [p.slug, { title: p.title, body: p.body }])),
  });
});

add('GET', '/api/setup/status', async (c) => json({ available: await setupAvailable(c.env) }));

add('GET', '/api/courses', async (c) => {
  const seeAll = c.user && isManager(c);
  const rows = await all(c,
    `SELECT c.id,c.title,c.slug,c.summary,c.description,c.duration_weeks,c.delivery_modes,c.enrollment_limit,c.status,
            p.title AS programme_title
       FROM courses c LEFT JOIN programmes p ON p.id=c.programme_id
      WHERE c.school_id=? AND (c.status='published' OR ?=1)
      ORDER BY c.created_at DESC`, c.school.id, seeAll ? 1 : 0);
  return json({ courses: rows });
});

add('GET', '/api/programmes', async (c) =>
  json({ programmes: await all(c, 'SELECT * FROM programmes WHERE school_id=? AND active=1 ORDER BY title', c.school.id) }));

add('POST', '/api/enquiries', async (c) => {
  if (!(await allow(c.env, 'enq:' + clientIp(c.req), 5, 3600000))) return fail('Too many messages. Please try again later.', 429);
  const d = await readBody(c.req);
  const name = clean(d.name, 120), email = normEmail(d.email), message = clean(d.message, 2000);
  if (!name || !isEmail(email) || message.length < 10) return fail('Enter your name, a valid email and a message of at least 10 characters.');
  await run(c, 'INSERT INTO enquiries(id,school_id,name,email,message) VALUES(?,?,?,?,?)', uid(), c.school.id, name, email, message);
  await sendMail(c.env, { to: c.school.contact_email || c.env.CONTACT_EMAIL, subject: `New enquiry for ${c.school.name}`, text: `From: ${name} <${email}>\n\n${message}` });
  return json({ message: 'Thank you. Your message has been received and we will reply by email.' }, 201);
});

add('GET', '/api/certificates/verify', async (c) => {
  const code = clean(c.url.searchParams.get('code'), 80);
  const r = await first(c,
    `SELECT ce.certificate_number,ce.issued_at,ce.status,u.full_name,co.title AS course_title
       FROM certificates ce JOIN users u ON u.id=ce.student_id JOIN courses co ON co.id=ce.course_id
      WHERE ce.verification_code=?`, code);
  return r ? json({ valid: r.status === 'issued', certificate: r }) : fail('Certificate not found.', 404);
});

// ======================================================================
// One-time owner setup (hidden once an owner exists)
// ======================================================================
add('POST', '/api/setup/owner', async (c) => {
  if (!(await setupAvailable(c.env))) return fail('Not found.', 404);
  if (!(await allow(c.env, 'setup:' + clientIp(c.req), 5, 3600000))) return fail('Too many attempts. Try again later.', 429);
  const d = await readBody(c.req);
  if (!safeEqual(d.bootstrap_token || '', c.env.BOOTSTRAP_TOKEN)) return fail('Invalid setup token.', 403);
  const name = clean(d.full_name, 120), email = normEmail(d.email), password = String(d.password || '');
  const allowedEmail = normEmail(c.env.OWNER_EMAIL);
  if (allowedEmail && email !== allowedEmail) return fail('This email is not authorised to own the platform.', 403);
  if (!name || !isEmail(email) || password.length < 10) return fail('Provide your name, email and a password of at least 10 characters.');

  const ph = await hashPassword(password);
  const existing = await first(c, 'SELECT id FROM users WHERE email=?', email);
  const id = existing ? existing.id : uid();
  // Both statements only act while no owner exists, so a double-submit cannot create two owners.
  const stmt = existing
    ? c.env.DB.prepare(
        `UPDATE users SET full_name=?,password_hash=?,role='owner',platform_role='platform_super_admin',status='active',email_verified=1
          WHERE id=? AND NOT EXISTS (SELECT 1 FROM users WHERE role='owner')`).bind(name, ph, id)
    : c.env.DB.prepare(
        `INSERT INTO users(id,full_name,email,password_hash,role,platform_role,email_verified)
         SELECT ?,?,?,?,'owner','platform_super_admin',1 WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='owner')`)
        .bind(id, name, email, ph);
  const res = await stmt.run();
  if (!res.meta.changes) return fail('Not found.', 404);
  await run(c, `INSERT INTO school_memberships(id,school_id,user_id,school_role,status) VALUES(?,?,?,'school_admin','active')
                ON CONFLICT(school_id,user_id) DO UPDATE SET school_role='school_admin',status='active'`,
    uid(), 'school-subwares', id);
  await audit(c.env, 'school-subwares', id, 'owner.created', 'user', id);
  return json({ message: 'Owner account created. You can now sign in.' }, 201);
});

// ======================================================================
// Authentication
// ======================================================================
add('POST', '/api/auth/register', async (c) => {
  if (!c.school) return fail('Open your school page to create an account.', 400);
  if (!(await allow(c.env, 'reg:' + clientIp(c.req), 10, 3600000))) return fail('Too many attempts. Try again later.', 429);
  const d = await readBody(c.req);
  const name = clean(d.full_name, 120), email = normEmail(d.email), password = String(d.password || '');
  if (!name || !email || !password) return fail('Name, email and password are required.');
  if (!isEmail(email)) return fail('Enter a valid email address.');
  if (password.length < 10) return fail('Use a password of at least 10 characters.');
  if (normEmail(c.env.OWNER_EMAIL) === email && !(await ownerExists(c))) return fail('This email address is reserved.', 409);

  const wantsInstructor = d.role === 'instructor';
  if (!wantsInstructor && c.school.student_limit &&
      (await first(c, "SELECT COUNT(*) n FROM school_memberships WHERE school_id=? AND school_role='student' AND status='active'", c.school.id)).n >= c.school.student_limit)
    return fail('This school has reached its student limit. Please contact the school.', 409);
  const userId = uid();
  const ph = await hashPassword(password);
  const stmts = [
    c.env.DB.prepare("INSERT INTO users(id,full_name,email,password_hash,role) VALUES(?,?,?,?,'student')").bind(userId, name, email, ph),
    c.env.DB.prepare('INSERT INTO school_memberships(id,school_id,user_id,school_role,status) VALUES(?,?,?,?,?)')
      .bind(uid(), c.school.id, userId, wantsInstructor ? 'instructor' : 'student', wantsInstructor ? 'pending' : 'active'),
  ];
  if (wantsInstructor) {
    stmts.push(c.env.DB.prepare(
      'INSERT INTO instructor_applications(id,school_id,user_id,qualifications,skills,proposed_courses,experience) VALUES(?,?,?,?,?,?,?)')
      .bind(uid(), c.school.id, userId, clean(d.qualifications, 500), clean(d.skills, 500), clean(d.proposed_courses, 500), clean(d.experience, 1500)));
  }
  try { await c.env.DB.batch(stmts); } catch { return fail('That email address is already registered. Sign in instead.', 409); }
  await audit(c.env, c.school.id, userId, 'account.registered', 'user', userId, wantsInstructor ? 'instructor' : 'student');
  try {
    const vt = randomToken(32);
    await c.env.DB.prepare("INSERT INTO password_tokens(token_hash,user_id,purpose,expires_at) VALUES(?,?, 'verify', ?)").bind(await sha256(vt), userId, new Date(Date.now() + 72 * 3600000).toISOString()).run();
    await sendMail(c.env, { to: email, subject: `Welcome to ${c.school.name}`, text: `Hello ${name}, your account is ready. Please confirm your email address.`, linkUrl: `${(c.env.SITE_URL || c.url.origin).replace(/\/$/, '')}/#verify=${vt}`, linkLabel: 'Confirm my email' });
  } catch { /* welcome email is best effort */ }
  return json({ message: wantsInstructor
    ? 'Application submitted. Sign in to follow its status; an administrator will review it.'
    : 'Account created. Please sign in.' }, 201);
});

add('POST', '/api/auth/login', async (c) => {
  const d = await readBody(c.req);
  const email = normEmail(d.email), password = String(d.password || '');
  const ipKey = 'login-ip:' + clientIp(c.req), mailKey = 'login:' + email;
  if (!(await allow(c.env, ipKey, 30, 900000)) || !(await allow(c.env, mailKey, 8, 900000)))
    return fail('Too many sign-in attempts. Please wait 15 minutes and try again.', 429);
  const u = await first(c, 'SELECT * FROM users WHERE email=?', email);
  if (!u) { await burnPasswordTime(); return fail('Email or password is incorrect.', 401); }
  if (!(await verifyPassword(password, u.password_hash))) return fail('Email or password is incorrect.', 401);
  if (u.status !== 'active') return fail('This account is not active. Contact info@subwares.com.', 403);
  await run(c, 'DELETE FROM rate_limits WHERE key=?', mailKey);
  await run(c, 'DELETE FROM sessions WHERE expires_at<?', new Date().toISOString());
  const token = await createSession(c.env, u.id);
  return json({ user: { id: u.id, full_name: u.full_name, email: u.email, role: u.role } }, 200, { 'set-cookie': sessionCookie(token) });
});

add('POST', '/api/auth/logout', async (c) => {
  const token = readCookie(c.req, COOKIE_NAME);
  if (token) await run(c, 'DELETE FROM sessions WHERE token_hash=?', await sha256(token));
  return json({ ok: true }, 200, { 'set-cookie': clearCookie() });
});

add('GET', '/api/auth/me', async (c) =>
  json({ user: c.user, access: c.user ? c.access : null }));

add('POST', '/api/auth/join', async (c) => {
  const g = need.user(c); if (g) return g;
  if (!c.school) return fail('Open your school page first.', 400);
  if (c.access.role) return fail('You already belong to this school.', 409);
  if (c.user.role === 'owner') return fail('Owner accounts already have access.', 409);
  await run(c, `INSERT OR IGNORE INTO school_memberships(id,school_id,user_id,school_role,status) VALUES(?,?,?,'student','active')`,
    uid(), c.school.id, c.user.id);
  return json({ message: `You have joined ${c.school.name}.` }, 201);
});

// ======================================================================
// Platform owner: schools
// ======================================================================
add('GET', '/api/platform/schools', async (c) => {
  const g = need.owner(c); if (g) return g;
  const rows = await all(c,
    `SELECT s.id,s.name,s.slug,s.description,s.brand_color,s.contact_email,s.status,s.created_at,
            (SELECT COUNT(*) FROM school_memberships m WHERE m.school_id=s.id AND m.school_role='student' AND m.status='active') AS students,
            (SELECT COUNT(*) FROM courses co WHERE co.school_id=s.id) AS courses,
            (SELECT COUNT(*) FROM school_memberships m WHERE m.school_id=s.id AND m.school_role='instructor' AND m.status='active') AS instructors,
            s.student_limit,
            (SELECT u.email FROM school_memberships m JOIN users u ON u.id=m.user_id WHERE m.school_id=s.id AND m.school_role='school_admin' ORDER BY m.created_at LIMIT 1) AS admin_email,
            (SELECT u.full_name FROM school_memberships m JOIN users u ON u.id=m.user_id WHERE m.school_id=s.id AND m.school_role='school_admin' ORDER BY m.created_at LIMIT 1) AS admin_name
       FROM schools s ORDER BY s.status='pending' DESC, s.name`);
  return json({ schools: rows.map((s) => ({ ...s, share_url: shareUrl(c, s.slug) })) });
});

add('POST', '/api/platform/schools', async (c) => {
  const g = need.owner(c); if (g) return g;
  const d = await readBody(c.req);
  const name = clean(d.name, 120), slug = slugify(d.slug || d.name);
  if (!name || !slug) return fail('School name is required.');
  const color = isHexColor(d.brand_color) ? d.brand_color : '#087f8c';
  const contact = clean(d.contact_email, 254).toLowerCase();
  if (contact && !isEmail(contact)) return fail('Enter a valid contact email.');
  const sid = uid();
  const stmts = [
    c.env.DB.prepare('INSERT INTO schools(id,name,slug,description,brand_color,contact_email) VALUES(?,?,?,?,?,?)')
      .bind(sid, name, slug, clean(d.description, 500), color, contact || c.env.CONTACT_EMAIL || ''),
    ...seedPages(c, sid, name, contact),
  ];
  try { await c.env.DB.batch(stmts); } catch { return fail('That school link is already in use. Choose a different name or slug.', 409); }
  let admin = null;
  const adminEmail = normEmail(d.admin_email);
  if (adminEmail) {
    const u = await first(c, 'SELECT id FROM users WHERE email=?', adminEmail);
    if (u) {
      await run(c, `INSERT INTO school_memberships(id,school_id,user_id,school_role,status) VALUES(?,?,?,'school_admin','active')
                    ON CONFLICT(school_id,user_id) DO UPDATE SET school_role='school_admin',status='active'`, uid(), sid, u.id);
      admin = adminEmail;
    }
  }
  await audit(c.env, sid, c.user.id, 'school.created', 'school', sid, slug);
  return json({
    school: { id: sid, name, slug }, share_url: shareUrl(c, slug),
    admin_assigned: admin,
    note: adminEmail && !admin ? 'No account exists for that admin email yet. Ask them to register on the school link, then assign them as admin.' : undefined,
  }, 201);
});

add('PATCH', '/api/platform/schools/:id', async (c) => {
  const g = need.owner(c); if (g) return g;
  const d = await readBody(c.req);
  if (!['active', 'suspended', 'pending'].includes(d.status)) return fail('Status must be active, suspended or pending.');
  const sch = await first(c, 'SELECT id,name,slug,status FROM schools WHERE id=?', c.params.id);
  if (!sch) return fail('School not found.', 404);
  await run(c, 'UPDATE schools SET status=? WHERE id=?', d.status, c.params.id);
  await audit(c.env, c.params.id, c.user.id, 'school.' + d.status, 'school', c.params.id);
  if (d.status === 'active' && sch.status === 'pending') {
    for (const a of await all(c, "SELECT u.id FROM school_memberships m JOIN users u ON u.id=m.user_id WHERE m.school_id=? AND m.school_role='school_admin'", sch.id))
      await notify(c.env, { userId: a.id, schoolId: sch.id, title: `${sch.name} is approved`, body: `Your school is live at ${shareUrl(c, sch.slug)}. Sign in to add courses and people.`, link: `/s/${sch.slug}`, email: true });
  }
  return json({ message: 'School updated.' });
});

add('POST', '/api/platform/school-admins', async (c) => {
  const g = need.owner(c); if (g) return g;
  const d = await readBody(c.req);
  const school = await first(c, 'SELECT id FROM schools WHERE id=?', clean(d.school_id, 80));
  const u = await first(c, 'SELECT id FROM users WHERE email=?', normEmail(d.email));
  if (!school) return fail('Choose a school.');
  if (!u) return fail('No account exists with that email. Ask them to register first.', 404);
  await run(c, `INSERT INTO school_memberships(id,school_id,user_id,school_role,status) VALUES(?,?,?,'school_admin','active')
                ON CONFLICT(school_id,user_id) DO UPDATE SET school_role='school_admin',status='active'`, uid(), school.id, u.id);
  await audit(c.env, school.id, c.user.id, 'school.admin.assigned', 'user', u.id);
  return json({ message: 'School administrator assigned.' }, 201);
});

// ======================================================================
// School administration: programmes, courses, enrolments, instructors
// ======================================================================
add('POST', '/api/programmes', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  const title = clean(d.title, 160);
  if (!title) return fail('Programme title is required.');
  let slug = slugify(d.slug || title);
  if (!slug.startsWith(c.school.slug + '-')) slug = `${c.school.slug}-${slug}`;
  const pid = uid();
  try {
    await run(c, 'INSERT INTO programmes(id,school_id,title,slug,description,duration_weeks) VALUES(?,?,?,?,?,?)',
      pid, c.school.id, title, slug, clean(d.description, 1000), Math.max(0, Number(d.duration_weeks) || 0));
  } catch { return fail('A programme with that name already exists.', 409); }
  await audit(c.env, c.school.id, c.user.id, 'programme.created', 'programme', pid);
  return json({ id: pid, message: 'Programme created.' }, 201);
});

add('POST', '/api/courses', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  const title = clean(d.title, 160);
  if (!title) return fail('Course title is required.');
  let slug = slugify(d.slug || title);
  if (!slug.startsWith(c.school.slug + '-')) slug = `${c.school.slug}-${slug}`;
  let programmeId = clean(d.programme_id, 80) || null;
  if (programmeId && !(await first(c, 'SELECT id FROM programmes WHERE id=? AND school_id=?', programmeId, c.school.id)))
    return fail('That programme does not belong to this school.');
  const status = ['draft', 'published'].includes(d.status) ? d.status : 'draft';
  const limit = Number(d.enrollment_limit) > 0 ? Math.floor(Number(d.enrollment_limit)) : null;
  const cid = uid();
  try {
    await run(c,
      `INSERT INTO courses(id,school_id,programme_id,title,slug,summary,description,duration_weeks,delivery_modes,enrollment_limit,status,created_by)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      cid, c.school.id, programmeId, title, slug, clean(d.summary, 500), clean(d.description, 4000),
      Math.max(0, Number(d.duration_weeks) || 0), JSON.stringify(['self-paced', 'instructor-led']), limit, status, c.user.id);
  } catch { return fail('A course with that name already exists.', 409); }
  await audit(c.env, c.school.id, c.user.id, 'course.created', 'course', cid);
  return json({ id: cid, message: 'Course created.' }, 201);
});

add('PATCH', '/api/courses/:id', async (c) => {
  const g = need.manager(c); if (g) return g;
  const course = await courseInSchool(c, c.params.id);
  if (!course) return fail('Course not found.', 404);
  const d = await readBody(c.req);
  const status = ['draft', 'published', 'archived'].includes(d.status) ? d.status : course.status;
  await run(c, 'UPDATE courses SET status=?,title=?,summary=?,duration_weeks=? WHERE id=?',
    status, clean(d.title, 160) || course.title, d.summary !== undefined ? clean(d.summary, 500) : course.summary,
    d.duration_weeks !== undefined ? Math.max(0, Number(d.duration_weeks) || 0) : course.duration_weeks, course.id);
  await audit(c.env, c.school.id, c.user.id, 'course.updated', 'course', course.id, status);
  return json({ message: 'Course updated.' });
});

add('POST', '/api/enrollments', async (c) => {
  const g = need.student(c); if (g) return g;
  const d = await readBody(c.req);
  const course = await first(c, "SELECT id,enrollment_limit FROM courses WHERE id=? AND school_id=? AND status='published'", clean(d.course_id, 80), c.school.id);
  if (!course) return fail('Course is not available.', 404);
  if (course.enrollment_limit) {
    const n = await first(c, "SELECT COUNT(*) AS n FROM enrollments WHERE course_id=? AND status IN ('pending','approved')", course.id);
    if (n.n >= course.enrollment_limit) return fail('This course has reached its enrolment limit.', 409);
  }
  const pre = await first(c, 'SELECT prerequisite_course_id AS p FROM courses WHERE id=?', course.id);
  let note = clean(d.note, 500);
  if (pre && pre.p && !(await first(c, "SELECT 1 x FROM certificates WHERE student_id=? AND course_id=? AND status='issued'", c.user.id, pre.p))) {
    const pc = await first(c, 'SELECT title FROM courses WHERE id=?', pre.p);
    if (!note) return json({ error: `This course follows "${pc ? pc.title : 'a previous course'}". Complete that first, or describe your equivalent qualification so an administrator can review it.`, need_note: true }, 409);
    note = 'EQUIVALENT QUALIFICATION CLAIMED: ' + note;
  }
  try {
    await run(c, "INSERT INTO enrollments(id,school_id,student_id,course_id,delivery_mode,status,note) VALUES(?,?,?,?,?,'pending',?)",
      uid(), c.school.id, c.user.id, course.id, d.delivery_mode === 'instructor-led' ? 'instructor-led' : 'self-paced', note);
  } catch { return fail('You have already applied for this course.', 409); }
  return json({ message: 'Application submitted for approval.' }, 201);
});

add('PATCH', '/api/admin/enrollments/:id', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  if (!['approved', 'rejected'].includes(d.status)) return fail('Status must be approved or rejected.');
  const e = await first(c, 'SELECT e.*,co.title FROM enrollments e JOIN courses co ON co.id=e.course_id WHERE e.id=? AND e.school_id=?', c.params.id, c.school.id);
  if (!e) return fail('Application not found.', 404);
  let cohortId = e.cohort_id;
  if (d.status === 'approved' && d.cohort_id) {
    const ch = await first(c, 'SELECT * FROM cohorts WHERE id=? AND school_id=? AND course_id=?', clean(d.cohort_id, 80), c.school.id, e.course_id);
    if (!ch) return fail('That cohort does not belong to this course.');
    if (ch.capacity && ch.id !== e.cohort_id && (await first(c, "SELECT COUNT(*) n FROM enrollments WHERE cohort_id=? AND status='approved'", ch.id)).n >= ch.capacity) return fail('That cohort is full.', 409);
    cohortId = ch.id;
  }
  await run(c, 'UPDATE enrollments SET status=?,cohort_id=? WHERE id=?', d.status, cohortId, e.id);
  await audit(c.env, c.school.id, c.user.id, 'enrollment.' + d.status, 'enrollment', c.params.id);
  await notify(c.env, { userId: e.student_id, schoolId: c.school.id, title: d.status === 'approved' ? `You are in: ${e.title}` : `Your application for ${e.title} was not approved`,
    body: d.status === 'approved' ? 'Your course is open. Start with Week 1.' : 'Contact your school administrator if you have questions.', link: `/s/${c.school.slug}#course=${e.course_id}`, email: true });
  return json({ message: 'Application ' + d.status + '.' });
});

add('PATCH', '/api/admin/instructor-applications/:id', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  if (!['approved', 'rejected'].includes(d.status)) return fail('Status must be approved or rejected.');
  const app = await first(c, 'SELECT id,user_id FROM instructor_applications WHERE id=? AND school_id=?', c.params.id, c.school.id);
  if (!app) return fail('Application not found.', 404);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE instructor_applications SET status=?,reviewed_by=? WHERE id=?').bind(d.status, c.user.id, app.id),
    c.env.DB.prepare('UPDATE school_memberships SET status=? WHERE school_id=? AND user_id=? AND school_role=?')
      .bind(d.status === 'approved' ? 'active' : 'rejected', c.school.id, app.user_id, 'instructor'),
  ]);
  await audit(c.env, c.school.id, c.user.id, 'instructor.application.' + d.status, 'application', app.id);
  return json({ message: 'Application ' + d.status + '.' });
});

add('POST', '/api/admin/assign-instructor', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  const course = await courseInSchool(c, clean(d.course_id, 80));
  const inst = await first(c,
    "SELECT user_id FROM school_memberships WHERE school_id=? AND user_id=? AND school_role='instructor' AND status='active'",
    c.school.id, clean(d.instructor_id, 80));
  if (!course || !inst) return fail('Choose an approved instructor and a course from this school.');
  if (await first(c, 'SELECT id FROM course_assignments WHERE course_id=? AND instructor_id=?', course.id, inst.user_id))
    return fail('That instructor is already assigned to this course.', 409);
  await run(c, 'INSERT INTO course_assignments(id,school_id,course_id,instructor_id,assigned_by) VALUES(?,?,?,?,?)',
    uid(), c.school.id, course.id, inst.user_id, c.user.id);
  return json({ message: 'Instructor assigned.' }, 201);
});

add('PUT', '/api/pages/:slug', async (c) => {
  const g = need.manager(c); if (g) return g;
  if (!/^[a-z0-9-]{1,40}$/.test(c.params.slug)) return fail('Page address must use letters, numbers and hyphens.');
  const d = await readBody(c.req);
  await run(c,
    `INSERT INTO pages(school_id,slug,title,body,updated_by,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP)
     ON CONFLICT(school_id,slug) DO UPDATE SET title=excluded.title,body=excluded.body,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP`,
    c.school.id, c.params.slug, clean(d.title, 160) || c.params.slug, clean(d.body, 5000), c.user.id);
  return json({ message: 'Page saved.' });
});

add('PATCH', '/api/admin/enquiries/:id', async (c) => {
  const g = need.manager(c); if (g) return g;
  await run(c, "UPDATE enquiries SET status='handled' WHERE id=? AND school_id=?", c.params.id, c.school.id);
  return json({ message: 'Marked as handled.' });
});

// ======================================================================
// Teaching: lessons, assignments, announcements, submissions
// ======================================================================
add('POST', '/api/lessons', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const course = await courseInSchool(c, clean(d.course_id, 80));
  if (!course || !(await canTeach(c, course.id))) return fail('You cannot add lessons to this course.', 403);
  const title = clean(d.title, 200);
  if (!title) return fail('Lesson title is required.');
  const lid = uid();
  await run(c, 'INSERT INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,created_by,week,kind,file_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    lid, c.school.id, course.id, title, clean(d.body, 12000), safeUrl(d.resource_url), Number(d.sort_order) || 0, d.published ? 1 : 0, c.user.id,
    Math.min(60, Math.max(1, Math.floor(Number(d.week)) || 1)), ['reading', 'video', 'file', 'link', 'page'].includes(d.kind) ? d.kind : 'reading', clean(d.file_id, 80) || null);
  return json({ id: lid, message: 'Lesson saved.' }, 201);
});

add('POST', '/api/assignments', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const course = await courseInSchool(c, clean(d.course_id, 80));
  if (!course || !(await canTeach(c, course.id))) return fail('You cannot add assignments to this course.', 403);
  const title = clean(d.title, 200);
  if (!title) return fail('Assignment title is required.');
  const aid = uid();
  const rubric = Array.isArray(d.rubric) ? d.rubric.slice(0, 30).map((r) => ({ criterion: clean(r.criterion, 200), points: Math.max(0, Number(r.points) || 0), description: clean(r.description, 400) })) : [];
  const rubricTotal = rubric.reduce((t, r) => t + r.points, 0);
  await run(c,
    'INSERT INTO assignments(id,school_id,course_id,title,instructions,resource_url,due_at,rubric_json,max_score,published,created_by,week,weight) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
    aid, c.school.id, course.id, title, clean(d.instructions, 8000), safeUrl(d.resource_url), clean(d.due_at, 40) || null,
    JSON.stringify(rubric), rubricTotal || Math.max(1, Number(d.max_score) || 100), d.published ? 1 : 0, c.user.id,
    Math.min(60, Math.max(1, Math.floor(Number(d.week)) || 1)), Math.max(0, Number(d.weight) || 0));
  return json({ id: aid, message: 'Assignment created.' }, 201);
});

add('POST', '/api/announcements', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const courseId = clean(d.course_id, 80) || null;
  if (courseId) {
    if (!(await courseInSchool(c, courseId)) || !(await canTeach(c, courseId))) return fail('You cannot post to this course.', 403);
  } else if (!isManager(c)) return fail('Only school administrators can post school-wide announcements.', 403);
  const title = clean(d.title, 200), body = clean(d.body, 4000);
  if (!title || !body) return fail('Title and message are required.');
  await run(c, 'INSERT INTO announcements(id,school_id,course_id,title,body,published,created_by) VALUES(?,?,?,?,?,1,?)',
    uid(), c.school.id, courseId, title, body, c.user.id);
  const audience = courseId
    ? await all(c, "SELECT DISTINCT student_id AS id FROM enrollments WHERE course_id=? AND status='approved'", courseId)
    : await all(c, "SELECT user_id AS id FROM school_memberships WHERE school_id=? AND status='active'", c.school.id);
  for (const a of audience.slice(0, 500)) if (a.id !== c.user.id) await notify(c.env, { userId: a.id, schoolId: c.school.id, title, body: body.slice(0, 300), link: courseId ? `/s/${c.school.slug}#course=${courseId}` : `/s/${c.school.slug}` });
  return json({ message: 'Announcement posted.' }, 201);
});

add('POST', '/api/submissions', async (c) => {
  const g = need.student(c); if (g) return g;
  const d = await readBody(c.req);
  const a = await first(c, 'SELECT id,course_id FROM assignments WHERE id=? AND school_id=? AND published=1', clean(d.assignment_id, 80), c.school.id);
  if (!a) return fail('Assignment not found or not published.', 404);
  if (!(await first(c, "SELECT id FROM enrollments WHERE student_id=? AND course_id=? AND status='approved'", c.user.id, a.course_id)))
    return fail('You must be approved for this course before submitting.', 403);
  const text = clean(d.response_text, 8000), link = safeUrl(d.attachment_url);
  let fileId = clean(d.file_id, 80) || null;
  if (fileId && !(await first(c, "SELECT id FROM files WHERE id=? AND user_id=? AND kind='submission'", fileId, c.user.id))) fileId = null;
  if (!text && !link && !fileId) return fail('Add an answer, upload a file, or paste a link to your work.');
  const existing = await first(c, 'SELECT id,status FROM submissions WHERE assignment_id=? AND student_id=?', a.id, c.user.id);
  if (existing) {
    if (existing.status !== 'returned') return fail('You have already submitted this. Your instructor can return it to you for resubmission.', 409);
    await run(c, "UPDATE submissions SET response_text=?,attachment_url=?,file_id=?,status='submitted',submitted_at=CURRENT_TIMESTAMP WHERE id=?", text, link, fileId, existing.id);
    return json({ id: existing.id, message: 'Resubmission received.' }, 201);
  }
  const sid = uid();
  await run(c, 'INSERT INTO submissions(id,school_id,assignment_id,student_id,response_text,attachment_url,file_id) VALUES(?,?,?,?,?,?,?)', sid, c.school.id, a.id, c.user.id, text, link, fileId);
  return json({ id: sid, message: 'Submission received.' }, 201);
});

add('PATCH', '/api/submissions/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const sub = await first(c,
    'SELECT s.id,s.student_id,a.course_id,a.max_score,a.title,a.rubric_json FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.id=? AND s.school_id=?',
    c.params.id, c.school.id);
  if (!sub || !(await canTeach(c, sub.course_id))) return fail('Submission not found.', 404);
  const feedback = clean(d.feedback, 4000);
  if (d.decision === 'return') {
    await run(c, "UPDATE submissions SET status='returned',feedback=?,graded_by=? WHERE id=?", feedback, c.user.id, sub.id);
    await notify(c.env, { userId: sub.student_id, schoolId: c.school.id, title: `Please resubmit: ${sub.title}`, body: feedback.slice(0, 300), link: `/s/${c.school.slug}#course=${sub.course_id}`, email: true });
    return json({ message: 'Returned to the student for resubmission.' });
  }
  let score = Number(d.score), scores = [];
  if (Array.isArray(d.rubric_scores)) {
    const rub = JSON.parse(sub.rubric_json || '[]');
    scores = rub.map((r, i) => Math.min(r.points, Math.max(0, Number(d.rubric_scores[i]) || 0)));
    score = scores.reduce((t, x) => t + x, 0);
  }
  if (!Number.isFinite(score) || score < 0 || score > sub.max_score) return fail(`Score must be between 0 and ${sub.max_score}.`);
  await run(c, "UPDATE submissions SET score=?,feedback=?,rubric_scores=?,status='graded',graded_by=?,graded_at=CURRENT_TIMESTAMP WHERE id=?",
    score, feedback, JSON.stringify(scores), c.user.id, sub.id);
  await notify(c.env, { userId: sub.student_id, schoolId: c.school.id, title: `Marked: ${sub.title}`, body: `You scored ${score} out of ${sub.max_score}.`, link: `/s/${c.school.slug}#course=${sub.course_id}`, email: true });
  return json({ message: 'Grade and feedback saved.' });
});


// ======================================================================
// Dashboard (role specific, always for the current school only)
// ======================================================================
add('GET', '/api/dashboard', async (c) => {
  const g = need.user(c); if (g) return g;
  const sid = c.school.id, role = c.access.role;

  if (!role) return json({ view: 'none' });

  if (role === 'instructor_pending') {
    const application = await first(c, 'SELECT status,created_at FROM instructor_applications WHERE user_id=? AND school_id=? ORDER BY created_at DESC LIMIT 1', c.user.id, sid);
    return json({ view: 'instructor_pending', application });
  }

  if (isManager(c)) {
    const count = async (sql, ...a) => (await first(c, sql, ...a)).n;
    const [students, instructors, courses, enrollmentsPending, appsPending, enquiriesNew] = await Promise.all([
      count("SELECT COUNT(*) n FROM school_memberships WHERE school_id=? AND school_role='student' AND status='active'", sid),
      count("SELECT COUNT(*) n FROM school_memberships WHERE school_id=? AND school_role='instructor' AND status='active'", sid),
      count('SELECT COUNT(*) n FROM courses WHERE school_id=?', sid),
      count("SELECT COUNT(*) n FROM enrollments WHERE school_id=? AND status='pending'", sid),
      count("SELECT COUNT(*) n FROM instructor_applications WHERE school_id=? AND status='pending'", sid),
      count("SELECT COUNT(*) n FROM enquiries WHERE school_id=? AND status='new'", sid),
    ]);
    const [programmes, courseRows, instructorRows, applications, enrollments, enquiries, announcements] = await Promise.all([
      all(c, 'SELECT id,title FROM programmes WHERE school_id=? AND active=1 ORDER BY title', sid),
      all(c, 'SELECT id,title,slug,status,duration_weeks,summary FROM courses WHERE school_id=? ORDER BY created_at DESC', sid),
      all(c, "SELECT u.id,u.full_name,u.email FROM school_memberships m JOIN users u ON u.id=m.user_id WHERE m.school_id=? AND m.school_role='instructor' AND m.status='active' ORDER BY u.full_name", sid),
      all(c, 'SELECT a.id,a.status,a.qualifications,a.skills,a.proposed_courses,a.experience,u.full_name,u.email FROM instructor_applications a JOIN users u ON u.id=a.user_id WHERE a.school_id=? ORDER BY a.created_at DESC LIMIT 50', sid),
      all(c, 'SELECT e.id,e.status,e.delivery_mode,e.enrolled_at,u.full_name,u.email,co.title AS course_title FROM enrollments e JOIN users u ON u.id=e.student_id JOIN courses co ON co.id=e.course_id WHERE e.school_id=? ORDER BY e.enrolled_at DESC LIMIT 100', sid),
      all(c, 'SELECT id,name,email,message,status,created_at FROM enquiries WHERE school_id=? ORDER BY created_at DESC LIMIT 50', sid),
      all(c, 'SELECT id,title,body,created_at FROM announcements WHERE school_id=? ORDER BY created_at DESC LIMIT 20', sid),
    ]);
    return json({
      view: 'manager', share_url: shareUrl(c, c.school.slug),
      stats: { students, instructors, courses, enrollments_pending: enrollmentsPending, applications_pending: appsPending, enquiries_new: enquiriesNew },
      programmes, courses: courseRows, instructors: instructorRows, applications, enrollments, enquiries, announcements,
    });
  }

  if (role === 'instructor') {
    const [courses, submissions, announcements] = await Promise.all([
      all(c, `SELECT DISTINCT co.id,co.title,co.status,co.duration_weeks FROM course_assignments ca JOIN courses co ON co.id=ca.course_id
               WHERE ca.instructor_id=? AND ca.school_id=? ORDER BY co.title`, c.user.id, sid),
      all(c, `SELECT s.id,s.status,s.score,s.feedback,s.response_text,s.attachment_url,s.submitted_at,a.title AS assignment_title,a.max_score,u.full_name AS student_name
                FROM submissions s JOIN assignments a ON a.id=s.assignment_id JOIN users u ON u.id=s.student_id
               WHERE s.school_id=? AND a.course_id IN (SELECT course_id FROM course_assignments WHERE instructor_id=? AND school_id=?)
               ORDER BY s.status='graded', s.submitted_at DESC LIMIT 100`, sid, c.user.id, sid),
      all(c, 'SELECT id,title,body,created_at FROM announcements WHERE school_id=? ORDER BY created_at DESC LIMIT 10', sid),
    ]);
    return json({ view: 'instructor', courses, submissions, announcements });
  }

  // student: lessons and assignments only appear once the enrolment is approved
  const [enrollments, lessons, assignments, announcements] = await Promise.all([
    all(c, 'SELECT e.id,e.course_id,e.status,e.delivery_mode,co.title AS course_title FROM enrollments e JOIN courses co ON co.id=e.course_id WHERE e.student_id=? AND e.school_id=? ORDER BY e.enrolled_at DESC', c.user.id, sid),
    all(c, `SELECT l.id,l.title,l.body,l.resource_url,co.title AS course_title FROM lessons l JOIN courses co ON co.id=l.course_id
              JOIN enrollments e ON e.course_id=l.course_id AND e.student_id=? AND e.status='approved'
             WHERE l.school_id=? AND l.published=1 ORDER BY co.title,l.sort_order`, c.user.id, sid),
    all(c, `SELECT a.id,a.title,a.instructions,a.resource_url,a.due_at,a.max_score,co.title AS course_title,
                   s.status AS submission_status,s.score,s.feedback
              FROM assignments a JOIN courses co ON co.id=a.course_id
              JOIN enrollments e ON e.course_id=a.course_id AND e.student_id=? AND e.status='approved'
              LEFT JOIN submissions s ON s.assignment_id=a.id AND s.student_id=?
             WHERE a.school_id=? AND a.published=1 ORDER BY a.due_at IS NULL, a.due_at`, c.user.id, c.user.id, sid),
    all(c, `SELECT n.id,n.title,n.body,n.created_at FROM announcements n
             WHERE n.school_id=? AND n.published=1
               AND (n.course_id IS NULL OR n.course_id IN (SELECT course_id FROM enrollments WHERE student_id=? AND status='approved'))
             ORDER BY n.created_at DESC LIMIT 20`, sid, c.user.id),
  ]);
  return json({ view: 'student', enrollments, lessons, assignments, announcements });
});
