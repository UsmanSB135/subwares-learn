'use strict';
// Subwares Learn front end. No inline scripts/handlers (the site's CSP forbids them).

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const SCHOOL_SLUG = location.pathname.startsWith('/s/')
  ? decodeURIComponent(location.pathname.split('/')[2] || '') : '';
const state = { config: null, me: null, access: null, dash: null };

// ---------- helpers ----------
async function api(path, opts = {}) {
  const headers = { 'content-type': 'application/json', ...(opts.headers || {}) };
  if (SCHOOL_SLUG) headers['x-school'] = SCHOOL_SLUG;
  const res = await fetch('/api' + path, { ...opts, headers, credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Something went wrong. Please try again.'); e.status = res.status; throw e; }
  return data;
}
const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });
const patch = (path, body) => api(path, { method: 'PATCH', body: JSON.stringify(body || {}) });
const put = (path, body) => api(path, { method: 'PUT', body: JSON.stringify(body || {}) });

const esc = (v = '') => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paras = (t) => String(t || '').split(/\n\s*\n/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('');
const fmtDate = (s) => {
  if (!s) return '';
  const d = new Date(String(s).includes('T') ? s : String(s).replace(' ', 'T') + 'Z');
  return isNaN(d) ? esc(s) : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};
const badge = (s) => `<span class="badge ${esc(s)}">${esc(s)}</span>`;
const safeHref = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');
const formObj = (f) => Object.fromEntries(new FormData(f).entries());

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
}
function setMsg(el, text, kind) { el.textContent = text || ''; el.className = 'formmsg' + (kind ? ' ' + kind : ''); }

function setView(view) {
  document.body.dataset.view = view;
  $('#authView').classList.toggle('hidden', view !== 'auth');
  $('#dashboardView').classList.toggle('hidden', view !== 'dashboard');
  $('#setupView').classList.toggle('hidden', view !== 'setup');
  const signedIn = !!state.me;
  $('#navAuth').textContent = signedIn ? 'Dashboard' : 'Sign in';
  $('#navLogout').classList.toggle('hidden', !signedIn);
  window.scrollTo(0, 0);
}

// ---------- public site ----------
function applyConfig(cfg) {
  const s = cfg.school;
  document.title = cfg.is_default_school ? 'Subwares Learn | Subwares Solutions' : `${s.name} | Learning`;
  if (/^#[0-9a-f]{6}$/i.test(s.brand_color || '')) document.documentElement.style.setProperty('--teal', s.brand_color);

  if (cfg.is_default_school) {
    $('#brandName').textContent = 'SUBWARES';
    $('#brandSub').textContent = 'LEARN';
    $('#heroEyebrow').textContent = 'SOFTWARE • HARDWARE • EXPERTISE';
    $('#heroTitle').innerHTML = 'Learn. Build. <em>Engineer.</em>';
    $('#heroText').textContent = s.description || 'Practical learning across computing, electronics and embedded systems.';
  } else {
    $('#brandName').textContent = s.name.toUpperCase();
    $('#brandSub').textContent = 'ON SUBWARES LEARN';
    $('#heroEyebrow').textContent = 'LEARNING PORTAL';
    $('#heroTitle').innerHTML = 'Welcome to <em>' + esc(s.name) + '</em>';
    $('#heroText').textContent = s.description || 'Explore courses and learning opportunities.';
  }
  $('#mainSiteLink').href = cfg.main_site;
  const about = cfg.pages.about || { title: 'About', body: '' };
  const contact = cfg.pages.contact || { title: 'Contact', body: '' };
  $('#aboutTitle').textContent = about.title;
  $('#aboutBody').innerHTML = paras(about.body);
  $('#contactTitle').textContent = contact.title;
  $('#contactBody').innerHTML = paras(contact.body);
  const mail = s.contact_email || cfg.contact_email;
  $('#contactEmail').textContent = mail;
  $('#contactEmail').href = 'mailto:' + mail;
}

async function loadCourses() {
  const box = $('#courseCards');
  try {
    const { courses } = await api('/courses');
    const published = courses.filter((c) => c.status === 'published');
    if (!published.length) { box.innerHTML = '<p class="muted">No courses are published yet. Please check back soon.</p>'; return; }
    const enrolled = new Set((state.dash?.enrollments || []).map((e) => e.course_id));
    box.innerHTML = published.map((c) => `
      <article class="course">
        <span class="tag">${c.duration_weeks ? esc(c.duration_weeks) + ' weeks' : 'Flexible'}${c.programme_title ? ' · ' + esc(c.programme_title) : ''}</span>
        <h3>${esc(c.title)}</h3>
        <p>${esc(c.summary || c.description)}</p>
        ${enrolled.has(c.id) ? '<span class="badge approved">Applied</span>'
          : `<button class="outline" type="button" data-act="apply" data-id="${esc(c.id)}">${state.me ? 'Apply to this course' : 'Create account to apply'}</button>`}
      </article>`).join('');
  } catch { box.innerHTML = '<p class="muted">Courses could not be loaded right now.</p>'; }
}

$('#enquiryForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('#enquiryMsg');
  try {
    const d = await post('/enquiries', formObj(e.target));
    e.target.reset(); setMsg(msg, d.message, 'success');
  } catch (x) { setMsg(msg, x.message, 'error'); }
});

// ---------- auth ----------
function openAuth(tab = 'login') {
  setView('auth');
  $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('#loginForm').classList.toggle('hidden', tab !== 'login');
  $('#registerForm').classList.toggle('hidden', tab !== 'register');
  setMsg($('#authMessage'), '');
}
$$('.tab').forEach((b) => (b.onclick = () => openAuth(b.dataset.tab)));
$('#authBack').onclick = () => setView('public');
$('#startSignup').onclick = () => openAuth('register');
$('#navAuth').onclick = () => (state.me ? showDashboard() : openAuth('login'));
$('#registerForm [name=role]').onchange = (e) => $('.instructor-fields').classList.toggle('hidden', e.target.value !== 'instructor');

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await post('/auth/login', formObj(e.target));
    e.target.reset();
    await loadSession();
    toast('Signed in successfully.');
    await showDashboard();
  } catch (x) { setMsg($('#authMessage'), x.message, 'error'); }
});
$('#registerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const d = await post('/auth/register', formObj(e.target));
    e.target.reset(); $('.instructor-fields').classList.add('hidden');
    openAuth('login'); setMsg($('#authMessage'), d.message, 'success');
  } catch (x) { setMsg($('#authMessage'), x.message, 'error'); }
});
$('#navLogout').onclick = async () => {
  try { await post('/auth/logout'); } catch { /* ignore */ }
  state.me = null; state.access = null; state.dash = null;
  setView('public'); loadCourses(); toast('Signed out.');
};

async function loadSession() {
  try {
    const d = await api('/auth/me');
    state.me = d.user; state.access = d.access;
  } catch { state.me = null; state.access = null; }
}

// ---------- dashboard ----------
const ROLE_LABEL = { owner: 'Platform owner', school_admin: 'School administrator', instructor: 'Instructor', student: 'Student', instructor_pending: 'Instructor applicant' };
const panel = (title, html, cls = '') => `<section class="panel ${cls}"><h3>${title}</h3>${html}</section>`;
const list = (rows, fn, empty = 'Nothing to show yet.') => (rows && rows.length ? rows.map(fn).join('') : `<p class="muted">${empty}</p>`);
const courseOptions = (courses) => courses.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join('');

async function showDashboard() {
  setView('dashboard');
  const role = state.access?.role;
  const schoolName = state.config.school.name;
  $('#welcome').textContent = `Signed in as ${state.me.full_name} · ${ROLE_LABEL[role] || 'No role yet'} · ${schoolName}`;
  $('#dashTitle').textContent = { owner: 'Owner dashboard', school_admin: 'School dashboard', instructor: 'Instructor dashboard', student: 'Student dashboard' }[role] || 'Dashboard';
  const box = $('#dashContent');
  box.innerHTML = '<p class="muted">Loading…</p>';
  try {
    const d = await api('/dashboard');
    state.dash = d;
    if (d.view === 'manager') box.innerHTML = renderManager(d);
    else if (d.view === 'instructor') box.innerHTML = renderInstructor(d);
    else if (d.view === 'student') box.innerHTML = renderStudent(d);
    else if (d.view === 'instructor_pending') {
      box.innerHTML = `<div class="notice">Your instructor application (${badge(d.application?.status || 'pending')}) is waiting for review by the school administrator. You will get teaching access once it is approved.</div>`;
    } else {
      box.innerHTML = `<div class="notice"><p>Your account is not yet part of <strong>${esc(schoolName)}</strong>.</p>
        <button class="button" type="button" data-act="join">Join ${esc(schoolName)} as a student</button></div>`;
    }
    if (d.view === 'manager' && state.access.role === 'owner') await loadPlatform();
    if (d.view === 'student') loadAvailableCourses(d);
    wirePageEditor();
  } catch (x) {
    if (x.status === 401) { state.me = null; openAuth('login'); setMsg($('#authMessage'), 'Your session expired. Please sign in again.', 'error'); }
    else box.innerHTML = `<div class="notice">${esc(x.message)}</div>`;
  }
}

function renderManager(d) {
  const s = d.stats;
  const stats = [['Students', s.students], ['Instructors', s.instructors], ['Courses', s.courses],
    ['Pending enrolments', s.enrollments_pending], ['Pending instructors', s.applications_pending], ['New enquiries', s.enquiries_new]]
    .map(([l, n]) => `<div class="stat"><strong>${esc(n)}</strong>${l}</div>`).join('');
  const pending = d.enrollments.filter((e) => e.status === 'pending');
  const pageSel = ['about', 'contact'].map((p) => `<option value="${p}">${p[0].toUpperCase() + p.slice(1)}</option>`).join('');
  return `
    <div class="stats">${stats}</div>
    <div class="dashgrid">
      ${panel('Your school link', `<p class="muted">Share this link with students. They register and sign in on this school's own page.</p>
        <div class="sharebox"><code>${esc(d.share_url)}</code><button class="outline small" type="button" data-act="copy" data-text="${esc(d.share_url)}">Copy</button></div>`)}
      ${panel('Enrolment requests', list(pending, (e) => `<div class="item"><b>${esc(e.full_name)}</b><small>${esc(e.email)} · ${esc(e.course_title)} · ${esc(e.delivery_mode)}</small>
        <div class="row"><button class="button small" type="button" data-act="enrol" data-status="approved" data-id="${esc(e.id)}">Approve</button>
        <button class="outline danger small" type="button" data-act="enrol" data-status="rejected" data-id="${esc(e.id)}">Reject</button></div></div>`, 'No pending requests.'))}
      ${panel('Instructor applications', list(d.applications, (a) => `<div class="item"><b>${esc(a.full_name)}</b> ${badge(a.status)}<small>${esc(a.email)}</small>
        <p>Qualifications: ${esc(a.qualifications)}\nSkills: ${esc(a.skills)}\nCan teach: ${esc(a.proposed_courses)}</p>
        ${a.status === 'pending' ? `<div class="row"><button class="button small" type="button" data-act="app" data-status="approved" data-id="${esc(a.id)}">Approve</button>
        <button class="outline danger small" type="button" data-act="app" data-status="rejected" data-id="${esc(a.id)}">Reject</button></div>` : ''}</div>`, 'No applications.'))}
      ${panel('Courses', list(d.courses, (c) => `<div class="item"><b>${esc(c.title)}</b> ${badge(c.status)}<small>${esc(c.duration_weeks)} weeks</small>
        <div class="row">${c.status !== 'published' ? `<button class="button small" type="button" data-act="course-status" data-status="published" data-id="${esc(c.id)}">Publish</button>` : `<button class="outline small" type="button" data-act="course-status" data-status="draft" data-id="${esc(c.id)}">Unpublish</button>`}
        ${c.status !== 'archived' ? `<button class="outline danger small" type="button" data-act="course-status" data-status="archived" data-id="${esc(c.id)}">Archive</button>` : ''}</div></div>`, 'No courses yet.'))}
      ${panel('Create a course', `<form class="inlineform" data-form="course">
        <input name="title" placeholder="Course title" required maxlength="160">
        <select name="programme_id"><option value="">Standalone course (no programme)</option>${d.programmes.map((p) => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}</select>
        <input name="summary" placeholder="Short summary" maxlength="500">
        <input name="duration_weeks" type="number" min="0" placeholder="Duration in weeks">
        <input name="enrollment_limit" type="number" min="0" placeholder="Enrolment limit (optional)">
        <select name="status"><option value="draft">Save as draft</option><option value="published">Publish now</option></select>
        <button class="button" type="submit">Create course</button></form>`)}
      ${panel('Create a programme', `<form class="inlineform" data-form="programme">
        <input name="title" placeholder="Programme title" required maxlength="160">
        <input name="duration_weeks" type="number" min="0" placeholder="Duration in weeks">
        <textarea name="description" placeholder="Description" maxlength="1000"></textarea>
        <button class="button" type="submit">Create programme</button></form>`)}
      ${panel('Assign instructor to course', `<form class="inlineform" data-form="assign">
        <select name="instructor_id" required><option value="">Choose approved instructor</option>${d.instructors.map((i) => `<option value="${esc(i.id)}">${esc(i.full_name)} (${esc(i.email)})</option>`).join('')}</select>
        <select name="course_id" required><option value="">Choose course</option>${courseOptions(d.courses)}</select>
        <button class="button" type="submit">Assign</button></form>`)}
      ${panel('Post an announcement', `<form class="inlineform" data-form="announcement">
        <select name="course_id"><option value="">Whole school</option>${courseOptions(d.courses)}</select>
        <input name="title" placeholder="Title" required maxlength="200">
        <textarea name="body" placeholder="Message" required maxlength="4000"></textarea>
        <button class="button" type="submit">Post</button></form>`)}
      ${panel('Enquiries from the contact form', list(d.enquiries, (q) => `<div class="item"><b>${esc(q.name)}</b> ${badge(q.status)}<small><a href="mailto:${esc(q.email)}">${esc(q.email)}</a> · ${fmtDate(q.created_at)}</small><p>${esc(q.message)}</p>
        ${q.status === 'new' ? `<button class="outline small" type="button" data-act="enquiry" data-id="${esc(q.id)}">Mark handled</button>` : ''}</div>`, 'No enquiries.'))}
      ${panel('Edit site pages', `<form class="inlineform" data-form="page">
        <select name="slug" id="pageSlug">${pageSel}</select>
        <input name="title" id="pageTitle" placeholder="Page title" required maxlength="160">
        <textarea name="body" id="pageBody" rows="6" placeholder="Page text (blank line = new paragraph)" maxlength="5000"></textarea>
        <button class="button" type="submit">Save page</button></form>`)}
    </div>
    <div id="platformArea"></div>`;
}

async function loadPlatform() {
  const area = $('#platformArea');
  try {
    const { schools } = await api('/platform/schools');
    area.innerHTML = `<h2 class="platform-title">Platform: all schools</h2><div class="dashgrid">
      ${panel('Schools', list(schools, (s) => `<div class="item"><b>${esc(s.name)}</b> ${badge(s.status)}<small>${esc(s.students)} students · ${esc(s.courses)} courses</small>
        <div class="sharebox"><code>${esc(s.share_url)}</code><button class="outline small" type="button" data-act="copy" data-text="${esc(s.share_url)}">Copy link</button></div>
        <div class="row">${s.status === 'active' ? `<button class="outline danger small" type="button" data-act="school-status" data-status="suspended" data-id="${esc(s.id)}">Suspend</button>` : `<button class="button small" type="button" data-act="school-status" data-status="active" data-id="${esc(s.id)}">Reactivate</button>`}</div></div>`), 'wide')}
      ${panel('Add a school', `<form class="inlineform" data-form="school">
        <input name="name" placeholder="School name" required maxlength="120">
        <input name="slug" placeholder="Link name, e.g. green-hill (optional)" maxlength="60">
        <textarea name="description" placeholder="Short description shown on the school's page" maxlength="500"></textarea>
        <input name="contact_email" type="email" placeholder="School contact email (optional)">
        <label>Brand colour <input name="brand_color" type="color" value="#087f8c"></label>
        <input name="admin_email" type="email" placeholder="School administrator's email (must already be registered)">
        <button class="button" type="submit">Create school and get link</button></form>`)}
      ${panel('Make someone a school administrator', `<form class="inlineform" data-form="school-admin">
        <select name="school_id" required><option value="">Choose school</option>${schools.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select>
        <input name="email" type="email" placeholder="Registered user's email" required>
        <button class="button" type="submit">Assign administrator</button></form>`)}
    </div>`;
  } catch (x) { area.innerHTML = `<div class="notice">${esc(x.message)}</div>`; }
}

function renderInstructor(d) {
  return `<div class="dashgrid">
    ${panel('Assigned courses', list(d.courses, (c) => `<div class="item"><b>${esc(c.title)}</b> ${badge(c.status)}<small>${esc(c.duration_weeks)} weeks</small></div>`, 'No courses assigned to you yet.'))}
    ${panel('Create lesson', `<form class="inlineform" data-form="lesson">
      <select name="course_id" required><option value="">Course</option>${courseOptions(d.courses)}</select>
      <input name="title" placeholder="Lesson title" required maxlength="200">
      <textarea name="body" placeholder="Lesson text"></textarea>
      <input name="resource_url" type="url" placeholder="PDF, video or resource link (https://…)">
      <label><input name="published" type="checkbox" value="1"> Publish lesson</label>
      <button class="button" type="submit">Save lesson</button></form>`)}
    ${panel('Create assignment', `<form class="inlineform" data-form="assignment">
      <select name="course_id" required><option value="">Course</option>${courseOptions(d.courses)}</select>
      <input name="title" placeholder="Assignment title" required maxlength="200">
      <textarea name="instructions" placeholder="Instructions"></textarea>
      <input name="resource_url" type="url" placeholder="Reference link (optional)">
      <input name="due_at" type="datetime-local">
      <input name="max_score" type="number" min="1" value="100">
      <textarea name="rubric_text" placeholder="Rubric criteria, one per line"></textarea>
      <label><input name="published" type="checkbox" value="1"> Publish assignment</label>
      <button class="button" type="submit">Create assignment</button></form>`)}
    ${panel('Post an announcement', `<form class="inlineform" data-form="announcement">
      <select name="course_id" required><option value="">Course</option>${courseOptions(d.courses)}</select>
      <input name="title" placeholder="Title" required maxlength="200">
      <textarea name="body" placeholder="Message" required maxlength="4000"></textarea>
      <button class="button" type="submit">Post</button></form>`)}
    ${panel('Submissions', list(d.submissions, (s) => `<div class="item"><b>${esc(s.assignment_title)} — ${esc(s.student_name)}</b> ${badge(s.status)}
      <small>${fmtDate(s.submitted_at)}${s.score != null ? ` · ${esc(s.score)}/${esc(s.max_score)}` : ''}</small>
      <p>${esc(s.response_text)}</p>${s.attachment_url ? `<a href="${safeHref(s.attachment_url)}" target="_blank" rel="noopener noreferrer">Open attachment</a>` : ''}
      <form class="inlineform" data-form="grade" data-id="${esc(s.id)}"><input name="score" type="number" min="0" max="${esc(s.max_score)}" step="any" placeholder="Score (max ${esc(s.max_score)})" value="${s.score ?? ''}" required>
      <textarea name="feedback" placeholder="Feedback">${esc(s.feedback || '')}</textarea><button class="button" type="submit">Save grade</button></form></div>`, 'No submissions yet.'), 'wide')}
  </div>`;
}

function renderStudent(d) {
  const approved = d.enrollments.some((e) => e.status === 'approved');
  return `<div class="dashgrid">
    ${panel('My course applications', list(d.enrollments, (e) => `<div class="item"><b>${esc(e.course_title)}</b> ${badge(e.status)}<small>${esc(e.delivery_mode)}</small></div>`, 'You have not applied for a course yet.'))}
    ${panel('Available courses', '<div id="availableCourses"><p class="muted">Loading…</p></div>')}
    ${panel('Lessons', approved ? list(d.lessons, (l) => `<div class="item"><b>${esc(l.title)}</b><small>${esc(l.course_title)}</small><p>${esc(l.body)}</p>${l.resource_url ? `<a href="${safeHref(l.resource_url)}" target="_blank" rel="noopener noreferrer">Open learning resource</a>` : ''}</div>`, 'No lessons have been published yet.')
      : '<p class="muted">Lessons appear here once a course application is approved.</p>')}
    ${panel('Assignments', approved ? list(d.assignments, (a) => `<div class="item"><b>${esc(a.title)}</b> ${a.submission_status ? badge(a.submission_status) : ''}
      <small>${esc(a.course_title)} · Due: ${a.due_at ? fmtDate(a.due_at) : 'not specified'} · Max ${esc(a.max_score)}</small><p>${esc(a.instructions)}</p>
      ${a.resource_url ? `<a href="${safeHref(a.resource_url)}" target="_blank" rel="noopener noreferrer">Open reference</a>` : ''}
      ${a.submission_status === 'graded' ? `<div class="notice">Score: <b>${esc(a.score)}/${esc(a.max_score)}</b>${a.feedback ? `<br>${esc(a.feedback)}` : ''}</div>`
        : a.submission_status ? '<p class="muted">Submitted. Waiting for your instructor.</p>'
        : `<form class="inlineform" data-form="submit" data-id="${esc(a.id)}"><textarea name="response_text" placeholder="Your answer / note"></textarea>
          <input name="attachment_url" type="url" placeholder="Share link to your Word/PDF/image file (https://…)"><button class="button" type="submit">Submit</button></form>`}</div>`, 'No assignments yet.')
      : '<p class="muted">Assignments appear here once a course application is approved.</p>', 'wide')}
    ${panel('Announcements', list(d.announcements, (a) => `<div class="item"><b>${esc(a.title)}</b><small>${fmtDate(a.created_at)}</small><p>${esc(a.body)}</p></div>`, 'No announcements.'))}
  </div>`;
}

async function loadAvailableCourses(d) {
  const box = $('#availableCourses'); if (!box) return;
  try {
    const { courses } = await api('/courses');
    const taken = new Set(d.enrollments.map((e) => e.course_id));
    const open = courses.filter((c) => c.status === 'published' && !taken.has(c.id));
    box.innerHTML = list(open, (c) => `<div class="item"><b>${esc(c.title)}</b><small>${esc(c.duration_weeks)} weeks</small><p>${esc(c.summary)}</p>
      <button class="outline small" type="button" data-act="apply" data-id="${esc(c.id)}">Apply to this course</button></div>`, 'No other courses are open right now.');
  } catch { box.innerHTML = '<p class="muted">Could not load courses.</p>'; }
}

function wirePageEditor() {
  const sel = $('#pageSlug'); if (!sel) return;
  const fill = () => { const p = state.config.pages[sel.value] || { title: '', body: '' }; $('#pageTitle').value = p.title; $('#pageBody').value = p.body; };
  sel.onchange = fill; fill();
}

// ---------- dashboard actions (event delegation) ----------
const formHandlers = {
  course: (d) => post('/courses', d),
  programme: (d) => post('/programmes', d),
  assign: (d) => post('/admin/assign-instructor', d),
  announcement: (d) => post('/announcements', d),
  lesson: (d, f) => post('/lessons', { ...d, published: f.published.checked }),
  assignment: (d, f) => {
    const rubric = String(d.rubric_text || '').split('\n').map((x) => x.trim()).filter(Boolean).map((criterion) => ({ criterion, points: 0 }));
    delete d.rubric_text;
    return post('/assignments', { ...d, rubric, published: f.published.checked });
  },
  grade: (d, f) => patch('/submissions/' + f.dataset.id, d),
  submit: (d, f) => post('/submissions', { ...d, assignment_id: f.dataset.id }),
  school: (d) => post('/platform/schools', d),
  'school-admin': (d) => post('/platform/school-admins', d),
  page: async (d) => {
    const r = await put('/pages/' + d.slug, d);
    state.config.pages[d.slug] = { title: d.title, body: d.body };
    applyConfig(state.config);
    return r;
  },
};

$('#dashContent').addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  try {
    const r = await formHandlers[f.dataset.form](formObj(f), f);
    toast(r.message || 'Saved.');
    if (f.dataset.form === 'school' && r.share_url) toast('School created. Link: ' + r.share_url);
    if (f.dataset.form === 'school' && r.note) toast(r.note);
    await showDashboard();
  } catch (x) { toast(x.message); }
});

const actions = {
  copy: async (b) => { try { await navigator.clipboard.writeText(b.dataset.text); toast('Link copied.'); } catch { toast(b.dataset.text); } },
  enrol: (b) => patch('/admin/enrollments/' + b.dataset.id, { status: b.dataset.status }),
  app: (b) => patch('/admin/instructor-applications/' + b.dataset.id, { status: b.dataset.status }),
  'course-status': (b) => patch('/courses/' + b.dataset.id, { status: b.dataset.status }),
  enquiry: (b) => patch('/admin/enquiries/' + b.dataset.id),
  'school-status': (b) => patch('/platform/schools/' + b.dataset.id, { status: b.dataset.status }),
  join: () => post('/auth/join'),
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act;
  if (act === 'apply') {
    if (!state.me) { openAuth('register'); return; }
    try { const r = await post('/enrollments', { course_id: b.dataset.id }); toast(r.message); await showDashboard(); } catch (x) { toast(x.message); }
    return;
  }
  if (!actions[act]) return;
  try {
    const r = await actions[act](b);
    if (act === 'copy') return;
    if (act === 'join') await loadSession();
    toast((r && r.message) || 'Done.');
    await showDashboard();
  } catch (x) { toast(x.message); }
});

// ---------- one-time owner setup (only reachable at /setup while no owner exists) ----------
async function initSetup() {
  let available = false;
  try { available = (await api('/setup/status')).available; } catch { /* treat as unavailable */ }
  if (!available) { location.replace('/'); return; }
  document.title = 'Platform setup';
  const box = $('#setupView');
  box.innerHTML = `<div class="authbox"><h2>Platform owner setup</h2>
    <p class="muted">This page works once, to create the platform owner. It disappears as soon as the owner exists.</p>
    <form id="setupForm">
      <label>Setup token<input name="bootstrap_token" type="password" autocomplete="off" required></label>
      <label>Full name<input name="full_name" autocomplete="name" required></label>
      <label>Owner email<input name="email" type="email" autocomplete="username" required></label>
      <label>Password (10+ characters)<input name="password" type="password" autocomplete="new-password" minlength="10" required></label>
      <button class="button" type="submit">Create owner</button></form>
    <p id="setupMsg" class="formmsg" role="status"></p></div>`;
  setView('setup');
  $('#setupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const d = await post('/setup/owner', formObj(e.target));
      setMsg($('#setupMsg'), d.message + ' Redirecting to sign in…', 'success');
      setTimeout(() => location.replace('/'), 1800);
    } catch (x) { setMsg($('#setupMsg'), x.message, 'error'); }
  });
}

// ---------- start ----------
(async function init() {
  $('#year').textContent = new Date().getFullYear();
  if (location.pathname === '/setup') { await initSetup(); return; }
  try {
    state.config = await api('/config');
  } catch (x) {
    document.body.innerHTML = `<main class="section"><h1>School not found</h1><p>${esc(x.message)}</p><p><a href="/">Go to Subwares Learn</a></p></main>`;
    return;
  }
  applyConfig(state.config);
  await loadSession();
  if (state.me) { await showDashboard(); loadCourses(); } else { setView('public'); loadCourses(); }
})();
