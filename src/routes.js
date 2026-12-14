// All API routes. Every query that touches school data is scoped by c.school.id,
// and every permission is derived from c.access (see worker.js -> loadAccess).

import {
  json, fail, readBody, clean, normEmail, isEmail, isHexColor, slugify, uid,
  hashPassword, verifyPassword, burnPasswordTime, safeEqual,
  createSession, sessionCookie, clearCookie, readCookie, COOKIE_NAME, sha256,
  allow, clientIp, audit,
} from './lib.js';

const routes = [];
const add = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:([a-z_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

export async function dispatch(c) {
  for (const r of routes) {
    if (r.method !== c.method) continue;
    const m = c.path.match(r.re);
    if (!m) continue;
    c.params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    return r.handler(c);
  }
  return fail('API endpoint not found.', 404);
}

// ---------- helpers ----------
const first = (c, sql, ...a) => c.env.DB.prepare(sql).bind(...a).first();
const all = async (c, sql, ...a) => (await c.env.DB.prepare(sql).bind(...a).all()).results;
const run = (c, sql, ...a) => c.env.DB.prepare(sql).bind(...a).run();

const isManager = (c) => c.access.role === 'owner' || c.access.role === 'school_admin';
const need = {
  user: (c) => (c.user ? null : fail('Please sign in.', 401)),
  manager: (c) => (!c.user ? fail('Please sign in.', 401) : isManager(c) ? null : fail('School administrator access required.', 403)),
  owner: (c) => (!c.user ? fail('Please sign in.', 401) : c.user.role === 'owner' ? null : fail('Platform owner access required.', 403)),
  student: (c) => (!c.user ? fail('Please sign in.', 401) : c.access.role === 'student' ? null : fail('Student access in this school is required.', 403)),
};

const shareUrl = (c, slug) => new URL('/s/' + slug, c.env.SITE_URL || c.url.origin).toString();
const publicSchool = (s) => ({
  name: s.name, slug: s.slug, description: s.description, logo_url: s.logo_url,
  brand_color: s.brand_color, contact_email: s.contact_email,
});
const ownerExists = async (c) => !!(await first(c, "SELECT 1 AS x FROM users WHERE role='owner' LIMIT 1"));
export const setupAvailable = async (env) => {
  if (!env.BOOTSTRAP_TOKEN) return false;
  return !(await env.DB.prepare("SELECT 1 AS x FROM users WHERE role='owner' LIMIT 1").first());
};

async function courseInSchool(c, courseId) {
  return first(c, 'SELECT * FROM courses WHERE id=? AND school_id=?', courseId, c.school.id);
}
async function canTeach(c, courseId) {
  if (isManager(c)) return true;
  if (c.access.role !== 'instructor') return false;
  return !!(await first(c, 'SELECT id FROM course_assignments WHERE course_id=? AND instructor_id=? AND school_id=?',
    courseId, c.user.id, c.school.id));
}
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
  if (!(await allow(c.env, 'reg:' + clientIp(c.req), 10, 3600000))) return fail('Too many attempts. Try again later.', 429);
  const d = await readBody(c.req);
  const name = clean(d.full_name, 120), email = normEmail(d.email), password = String(d.password || '');
  if (!name || !email || !password) return fail('Name, email and password are required.');
  if (!isEmail(email)) return fail('Enter a valid email address.');
  if (password.length < 10) return fail('Use a password of at least 10 characters.');
  if (normEmail(c.env.OWNER_EMAIL) === email && !(await ownerExists(c))) return fail('This email address is reserved.', 409);

  const wantsInstructor = d.role === 'instructor';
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
            (SELECT COUNT(*) FROM courses co WHERE co.school_id=s.id) AS courses
       FROM schools s ORDER BY s.name`);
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
  if (!['active', 'suspended'].includes(d.status)) return fail('Status must be active or suspended.');
  await run(c, 'UPDATE schools SET status=? WHERE id=?', d.status, c.params.id);
  await audit(c.env, c.params.id, c.user.id, 'school.' + d.status, 'school', c.params.id);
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
  try {
    await run(c, "INSERT INTO enrollments(id,school_id,student_id,course_id,delivery_mode,status) VALUES(?,?,?,?,?,'pending')",
      uid(), c.school.id, c.user.id, course.id, d.delivery_mode === 'instructor-led' ? 'instructor-led' : 'self-paced');
  } catch { return fail('You have already applied for this course.', 409); }
  return json({ message: 'Application submitted for approval.' }, 201);
});

add('PATCH', '/api/admin/enrollments/:id', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  if (!['approved', 'rejected'].includes(d.status)) return fail('Status must be approved or rejected.');
  const res = await run(c, 'UPDATE enrollments SET status=? WHERE id=? AND school_id=?', d.status, c.params.id, c.school.id);
  if (!res.meta.changes) return fail('Application not found.', 404);
  await audit(c.env, c.school.id, c.user.id, 'enrollment.' + d.status, 'enrollment', c.params.id);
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
  if (!['about', 'contact'].includes(c.params.slug)) return fail('Only the About and Contact pages can be edited.');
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
  await run(c, 'INSERT INTO lessons(id,school_id,course_id,title,body,resource_url,sort_order,published,created_by) VALUES(?,?,?,?,?,?,?,?,?)',
    lid, c.school.id, course.id, title, clean(d.body, 8000), safeUrl(d.resource_url), Number(d.sort_order) || 0, d.published ? 1 : 0, c.user.id);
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
  const rubric = Array.isArray(d.rubric) ? d.rubric.slice(0, 30).map((r) => ({ criterion: clean(r.criterion, 200), points: Number(r.points) || 0 })) : [];
  await run(c,
    'INSERT INTO assignments(id,school_id,course_id,title,instructions,resource_url,due_at,rubric_json,max_score,published,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    aid, c.school.id, course.id, title, clean(d.instructions, 8000), safeUrl(d.resource_url), clean(d.due_at, 40) || null,
    JSON.stringify(rubric), Math.max(1, Number(d.max_score) || 100), d.published ? 1 : 0, c.user.id);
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
  if (!text && !link) return fail('Add an answer or a link to your file.');
  const sid = uid();
  try {
    await run(c, 'INSERT INTO submissions(id,school_id,assignment_id,student_id,response_text,attachment_url) VALUES(?,?,?,?,?,?)',
      sid, c.school.id, a.id, c.user.id, text, link);
  } catch { return fail('A submission already exists. Ask your instructor to enable a resubmission.', 409); }
  return json({ id: sid, message: 'Submission received.' }, 201);
});

add('PATCH', '/api/submissions/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const sub = await first(c,
    'SELECT s.id,a.course_id,a.max_score FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.id=? AND s.school_id=?',
    c.params.id, c.school.id);
  if (!sub || !(await canTeach(c, sub.course_id))) return fail('Submission not found.', 404);
  const score = Number(d.score);
  if (!Number.isFinite(score) || score < 0 || score > sub.max_score) return fail(`Score must be between 0 and ${sub.max_score}.`);
  await run(c, "UPDATE submissions SET score=?,feedback=?,status='graded',graded_by=?,graded_at=CURRENT_TIMESTAMP WHERE id=?",
    score, clean(d.feedback, 4000), c.user.id, sub.id);
  return json({ message: 'Grade and feedback saved.' });
});

function safeUrl(v) {
  const s = clean(v, 1000);
  if (!s) return '';
  try { const u = new URL(s); return ['http:', 'https:'].includes(u.protocol) ? u.toString() : ''; } catch { return ''; }
}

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
