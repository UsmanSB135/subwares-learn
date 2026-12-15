'use strict';
// Subwares Learn front end (core). No inline scripts or styles: the site CSP forbids them.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const SW = (window.SW = { routes: [], acts: {}, forms: {}, S: {} });
const S = SW.S;
S.slug = location.pathname.startsWith('/s/') ? decodeURIComponent(location.pathname.split('/')[2] || '') : '';
S.me = null; S.access = null; S.cfg = null;

// ---------- helpers ----------
SW.api = async (path, opts = {}) => {
  const headers = { 'content-type': 'application/json', ...(opts.headers || {}) };
  if (S.slug) headers['x-school'] = S.slug;
  const res = await fetch('/api' + path, { ...opts, headers, credentials: 'same-origin' });
  if (res.headers.get('content-type') && !res.headers.get('content-type').includes('json')) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || 'Something went wrong. Please try again.'); e.status = res.status; e.data = data; throw e; }
  return data;
};
const api = SW.api;
const send = (m) => (path, body) => api(path, { method: m, body: JSON.stringify(body || {}) });
const post = (SW.post = send('POST')), patch = (SW.patch = send('PATCH')), put = (SW.put = send('PUT')), del = (SW.del = send('DELETE'));
const esc = (SW.esc = (v = '') => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
SW.paras = (t) => String(t || '').split(/\n\s*\n/).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
SW.date = (s) => {
  if (!s) return '';
  const d = new Date(String(s).includes('T') ? s : String(s).length <= 10 ? s + 'T00:00:00' : String(s).replace(' ', 'T') + 'Z');
  return isNaN(d) ? esc(s) : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};
SW.dt = (s) => { if (!s) return ''; const d = new Date(String(s).includes('T') ? s : String(s).replace(' ', 'T') + 'Z'); return isNaN(d) ? esc(s) : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
SW.badge = (s) => `<span class="badge ${esc(s)}">${esc(String(s).replace(/_/g, ' '))}</span>`;
SW.safeHref = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');
SW.formObj = (f) => Object.fromEntries(new FormData(f).entries());
SW.pct = (n) => (n == null ? '–' : (Math.round(n * 10) / 10) + '%');
let tt;
SW.toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 4200); };
SW.msg = (el, text, kind) => { if (!el) return; el.textContent = text || ''; el.className = 'formmsg' + (kind ? ' ' + kind : ''); };
SW.base = () => (S.slug ? '/s/' + encodeURIComponent(S.slug) : '/');
SW.go = (h) => { if (location.hash === h) SW.route(); else location.hash = h; };
SW.render = (html) => { $('#app').innerHTML = html; window.scrollTo(0, 0); };
SW.csv = (rows, name) => {
  const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const blob = new Blob(['﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
SW.readFile = (file) => new Promise((ok, no) => {
  const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('Could not read that file.')); r.readAsDataURL(file);
});
SW.upload = async (file, kind) => {
  if (!file || !file.size) return null;
  if (file.size > 1300000) throw new Error('That file is over 1.3 MB. Use a smaller file, or paste a link to it (Google Drive, OneDrive, GitHub).');
  const d = await SW.readFile(file);
  return post('/files', { name: file.name, data: d, kind });
};
SW.isStaff = () => ['owner', 'school_admin', 'instructor'].includes(S.access && S.access.role);
SW.isManager = () => ['owner', 'school_admin'].includes(S.access && S.access.role);

// ---------- modal ----------
SW.modal = ({ title, body, wide }) => {
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modalbg" data-act="modal-bg"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${body}</div></div>`;
  const f = $('input,select,textarea', root); if (f) f.focus();
  return root;
};
SW.closeModal = () => { $('#modalRoot').innerHTML = ''; };
// Build a form from a field list; onSubmit(values, formEl) is awaited; errors show inside the dialog.
SW.formModal = ({ title, fields, submit = 'Save', wide, onSubmit, extra = '' }) => {
  const fld = (f) => {
    const v = f.value ?? '', n = esc(f.name), help = f.help ? `<span class="help">${esc(f.help)}</span>` : '';
    if (f.type === 'textarea') return `<label>${esc(f.label)}<textarea name="${n}" ${f.rows ? `rows="${f.rows}"` : ''} ${f.required ? 'required' : ''} placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>${help}</label>`;
    if (f.type === 'select') return `<label>${esc(f.label)}<select name="${n}">${f.options.map((o) => { const [val, lab] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>${help}</label>`;
    if (f.type === 'checkbox') return `<label class="chk"><input type="checkbox" name="${n}" ${v ? 'checked' : ''}>${esc(f.label)}</label>`;
    if (f.type === 'file') return `<label>${esc(f.label)}<input type="file" name="${n}" ${f.accept ? `accept="${esc(f.accept)}"` : ''}>${help}</label>`;
    return `<label>${esc(f.label)}<input name="${n}" type="${f.type || 'text'}" value="${esc(v)}" ${f.required ? 'required' : ''} ${f.min != null ? `min="${f.min}"` : ''} ${f.step ? `step="${f.step}"` : ''} placeholder="${esc(f.placeholder || '')}">${help}</label>`;
  };
  const root = SW.modal({ title, wide, body: `<form id="mform" novalidate>${fields.map(fld).join('')}${extra}<p class="formmsg" id="mmsg" role="status"></p><div class="btnrow"><button class="btn" type="submit">${esc(submit)}</button><button class="btn line" type="button" data-act="modal-close">Cancel</button></div></form>` });
  $('#mform', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target, vals = {};
    for (const f of fields) {
      const el = form.elements[f.name]; if (!el) continue;
      vals[f.name] = f.type === 'checkbox' ? el.checked : f.type === 'file' ? el.files[0] || null : el.value;
    }
    const btn = $('button[type=submit]', form); btn.disabled = true; SW.msg($('#mmsg'), 'Saving…');
    try { await onSubmit(vals, form); SW.closeModal(); } catch (x) { SW.msg($('#mmsg'), x.message, 'err'); btn.disabled = false; }
  });
};
SW.confirm = ({ title, text, yes = 'Confirm', danger, onYes }) => {
  const root = SW.modal({ title, body: `<p>${esc(text)}</p><p class="formmsg" id="mmsg"></p><div class="btnrow"><button class="btn ${danger ? 'danger' : ''}" id="cyes" type="button">${esc(yes)}</button><button class="btn line" type="button" data-act="modal-close">Cancel</button></div>` });
  $('#cyes', root).addEventListener('click', async () => { try { await onYes(); SW.closeModal(); } catch (x) { SW.msg($('#mmsg'), x.message, 'err'); } });
};

// ---------- global event delegation ----------
SW.acts['modal-close'] = () => SW.closeModal();
document.addEventListener('click', async (e) => {
  const bg = e.target.closest('[data-act="modal-bg"]');
  if (bg && e.target === bg) return SW.closeModal();
  const el = e.target.closest('[data-act]'); if (!el) return;
  const fn = SW.acts[el.dataset.act]; if (!fn || el.dataset.act === 'modal-bg') return;
  e.preventDefault();
  try { await fn(el, e); } catch (x) { SW.toast(x.message || 'Something went wrong.'); }
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const fn = SW.forms[f.dataset.form]; if (!fn) return;
  const m = $('.formmsg', f); const btn = $('button[type=submit]', f);
  if (btn) btn.disabled = true; SW.msg(m, 'Please wait…');
  try { await fn(f, m); } catch (x) { SW.msg(m, x.message, 'err'); } finally { if (btn) btn.disabled = false; }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') SW.closeModal(); });


// ---------- theme, logo and welcome panel ----------
const mix = (hex, to, t) => { const n = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const a = n(hex), b = n(to); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
SW.DEF = {
  platform: {
    primary: '#0b1f66', accent: '#1aa3e8', layout: 'split', watermark: true,
    hero_title: 'One platform. Many schools. Real learning.',
    hero_text: 'Run your courses, cohorts, assessments and certificates on Subwares LMS. Each school gets its own page, branding, people and administrators.',
    welcome_title: 'Welcome to Subwares LMS',
    welcome_text: 'Subwares LMS is a learning platform where schools and training centres run their courses online. Students learn week by week, submit work, take quizzes and earn certificates that anyone can verify.',
    student_notes: '1. Open your school from the list below and choose Sign up the first time.\n2. Apply for a course and wait for approval. You will get an email from no-reply@subwares.com.\n3. Log in any time to continue learning. Forgot your password? Use Forgot password.',
    instructor_notes: '1. Open your school and sign up as an instructor. The school administrator approves you.\n2. Once assigned, open your course to edit lessons, assignments, quizzes and grade work.\n3. Want to run your own school? Use Apply your school.',
    login_note: 'Need help? Email info@subwares.com.', footer_note: '',
  },
  school: {
    welcome_text: '', student_notes: '1. Choose Sign up the first time, then Log in with your email and password.\n2. Apply for a course and wait for approval. You will receive an email when it is approved.\n3. Open your course each week, finish lessons, and submit assignments on time.\n4. Forgot your password? Use Forgot password on the login page.',
    instructor_notes: '1. Sign up as an instructor. The school administrator will approve you.\n2. Once assigned to a course you can edit it, set assignments and quizzes, and grade work.',
  },
};
SW.theme = (d) => {
  const r = document.documentElement.style;
  const pr = (d && d.primary) || SW.DEF.platform.primary, ac = (d && d.accent) || SW.DEF.platform.accent;
  r.setProperty('--navy', pr); r.setProperty('--navy2', mix(pr, '#ffffff', 0.14)); r.setProperty('--teal', ac); r.setProperty('--teal-d', mix(ac, '#000000', 0.28));
  r.setProperty('--pale', mix(ac, '#ffffff', 0.93));
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = pr;
};
// The design in force on this page: the school's, or the platform owner's.
SW.design = () => {
  if (S.slug && S.cfg) { const d = S.cfg.school.design; return { ...SW.DEF.platform, ...d, welcome_title: d.welcome_title || 'Welcome to ' + S.cfg.school.name, welcome_text: d.welcome_text || S.cfg.school.description || '', student_notes: d.student_notes || SW.DEF.school.student_notes, instructor_notes: d.instructor_notes || SW.DEF.school.instructor_notes }; }
  return { ...SW.DEF.platform, ...Object.fromEntries(Object.entries((S.platform && S.platform.design) || {}).filter(([, v]) => v !== '' && v != null)) };
};
SW.logoUrl = () => {
  if (S.slug && S.cfg) { const sc = S.cfg.school; return sc.has_logo ? '/api/school-logo?s=' + encodeURIComponent(sc.slug) + '&v=' + (S.logoV || 0) : (S.cfg.is_default_school ? '/logo.jpg' : ''); }
  return S.platform && S.platform.has_logo ? '/api/platform-logo?v=' + (S.logoV || 0) : '/logo.jpg';
};
SW.heroWm = () => { const l = SW.logoUrl(); return l && SW.design().watermark ? `<img class="hwm" src="${esc(l)}" alt="" aria-hidden="true">` : ''; };
SW.list = (t) => { const l = String(t || '').split(/\n+/).map((x) => x.trim()).filter(Boolean); return l.length ? `<ul class="steps">${l.map((x) => `<li>${esc(x.replace(/^\d+[.)]\s*/, ''))}</li>`).join('')}</ul>` : ''; };
SW.welcomePanel = () => {
  const d = SW.design(), logo = SW.logoUrl(), who = S.slug && S.cfg ? S.cfg.school.name : 'Subwares LMS';
  return `<div class="welcome">${logo && d.watermark ? `<img class="wm" src="${esc(logo)}" alt="" aria-hidden="true">` : ''}
    <div class="wcontent">${logo ? `<img class="wlogo" src="${esc(logo)}" alt="${esc(who)} logo">` : ''}
    <h2>${esc(d.welcome_title || 'Welcome')}</h2>${SW.paras(d.welcome_text)}
    <h3>Students</h3>${SW.list(d.student_notes)}<h3>Instructors</h3>${SW.list(d.instructor_notes)}
    ${d.login_note ? `<p class="callout">${esc(d.login_note)}</p>` : ''}</div></div>`;
};
// Welcome text and the login/sign-up box together; side by side or stacked, as the design says.
SW.authPage = (inner) => SW.render(`<div class="wrap"><div class="authgrid ${SW.design().layout === 'stacked' ? 'stacked' : ''}">${SW.welcomePanel()}<div class="card authcard">${inner}</div></div></div>`);

// ---------- shell: header and footer ----------
SW.unread = 0;
SW.header = () => {
  const me = S.me, name = S.cfg ? S.cfg.school.name : 'SUBWARES';
  const lg = SW.logoUrl(), limg = lg ? `<img class="blogo" src="${esc(lg)}" alt="">` : '';
  const brand = S.slug && S.cfg
    ? `<a class="brand" href="${SW.base()}">${limg}<span class="bt"><span>${esc(name.toUpperCase())}</span><small>${S.cfg.is_default_school ? 'SCHOOL · ON SUBWARES LMS' : 'ON SUBWARES LMS'}</small></span></a>`
    : `<a class="brand" href="${SW.base()}">${limg}<span class="bt"><span>SUBWARES</span><small>LMS</small></span></a>`;
  const nl = (h, t) => `<a class="nl ${location.hash === h ? 'on' : ''}" href="${h}">${t}</a>`;
  let nav = '';
  if (S.slug) {
    nav += nl('#/', 'Home');
    if (me && S.access && S.access.role) nav += nl('#/dash', 'My learning');
    nav += nl('#/courses', 'Courses') + nl('#/page/about', 'About') + nl('#/page/contact', 'Contact');
    if (me && SW.isManager()) nav += nl('#/admin', 'Administration');
  } else {
    nav += nl('#/', 'Home') + nl('#/schools', 'Schools') + nl('#/verify', 'Verify certificate') + nl('#/apply', 'Apply your school');
    if (me && me.role === 'owner') nav += nl('#/owner', 'Platform owner');
  }
  let right;
  if (me) {
    right = `<button class="bell" data-act="bell" aria-label="Notifications">&#128276;${SW.unread ? `<b>${SW.unread}</b>` : ''}</button>
      <a class="nl" href="#/profile">${esc(me.full_name.split(' ')[0])}</a><button class="btn ghost sm" data-act="logout" type="button">Sign out</button>`;
  } else {
    right = `<span class="authbtns"><a class="btn ghost sm" href="#/login">Log in</a><a class="btn light sm" href="#/signup">Sign up</a></span>`;
  }
  $('#top').innerHTML = brand + `<nav aria-label="Main">${nav}${right}</nav>`;
  const fn = S.cfg ? S.cfg.school.name : 'Subwares Learn';
  $('#foot').innerHTML = `<div><strong>${esc(fn)}</strong>${S.slug ? ' · powered by Subwares Learn' : ' · a learning platform by Subwares Solutions'}</div>
    <div class="fl"><a href="https://subwares.com" rel="noopener">subwares.com</a><a href="mailto:${esc((S.cfg && S.cfg.school.contact_email) || 'info@subwares.com')}">${esc((S.cfg && S.cfg.school.contact_email) || 'info@subwares.com')}</a>
    ${S.slug ? '<a href="/">All schools</a>' : ''}<a href="#/verify">Verify a certificate</a>${S.slug ? '' : '<a href="#/owner-login">Platform owner</a>'}</div>
    <div>&copy; ${new Date().getFullYear()} Subwares Solutions. All rights reserved.</div>`;
};
SW.acts.logout = async () => { try { await post('/auth/logout'); } catch { /* ignore */ } S.me = null; S.access = null; SW.unread = 0; SW.header(); SW.go('#/'); };
SW.acts.bell = async () => {
  const d = await api('/notifications');
  SW.modal({ title: 'Notifications', body: (d.notifications.length ? d.notifications.map((n) => `<div class="thread"><strong>${esc(n.title)}</strong>${n.read ? '' : ' <span class="badge pending">new</span>'}<div class="meta">${SW.dt(n.created_at)}</div>${n.body ? `<div>${esc(n.body)}</div>` : ''}</div>`).join('') : '<p class="muted">Nothing yet.</p>') + '<div class="btnrow"><button class="btn line" data-act="modal-close">Close</button></div>' });
  if (d.unread) { await post('/notifications/read'); SW.unread = 0; SW.header(); }
};
SW.refreshMe = async () => {
  const d = await api('/auth/me'); S.me = d.user; S.access = d.access;
  SW.unread = 0;
  if (S.me) { try { SW.unread = (await api('/notifications')).unread; } catch { /* ignore */ } }
};

// ---------- router ----------
SW.route = async () => {
  const h = location.hash || '#/';
  let m;
  if ((m = /^#reset=(.+)$/.exec(h))) return SW.viewReset(m[1]);
  if ((m = /^#verify=(.+)$/.exec(h))) return SW.viewVerify(m[1]);
  if ((m = /^#course=(.+)$/.exec(h))) return SW.go('#/c/' + m[1]);
  SW.header();
  const path = (h.replace(/^#/, '') || '/').split('#')[0];
  for (const [re, fn] of SW.routes) {
    const mm = re.exec(path);
    if (mm) {
      try { await fn(...mm.slice(1).map((z) => (z === undefined ? z : decodeURIComponent(z)))); } catch (x) { console.error(x.stack); SW.render(`<div class="wrap"><div class="callout bad">${esc(x.message)}</div><p><a href="#/">Back to home</a></p></div>`); }
      SW.header(); return;
    }
  }
  SW.render('<div class="wrap"><h2>Page not found</h2><p><a href="#/">Go home</a></p></div>');
};
const R = (re, fn) => SW.routes.push([re, fn]);
SW.R = R;
SW.needLogin = () => { if (!S.me) { SW.go('#/login'); return false; } return true; };
window.addEventListener('hashchange', () => SW.route());

// ---------- platform landing (learn.subwares.com) ----------
R(/^\/$/, async () => (S.slug ? SW.schoolHome() : SW.platformHome()));
SW.platformHome = async () => {
  const p = S.platform || (S.platform = await api('/platform/public'));
  const cards = p.schools.map((s) => `<div class="card"><h3><span class="swatch"></span>${esc(s.name)}</h3><p class="muted">${esc(s.description || 'Courses and programmes.')}</p>
    <a class="btn sm" href="/s/${encodeURIComponent(s.slug)}">${s.slug === p.home_school ? 'Open school' : 'Open school'}</a></div>`).join('');
  const feat = p.schools.find((s) => s.slug === p.home_school);
  SW.render(`
  <section class="hero">${SW.heroWm()}<div class="wrap">
    <p class="eyebrow">SUBWARES LMS · LEARNING PLATFORM FOR SCHOOLS</p>
    <h1>${esc(SW.design().hero_title)}</h1>
    <p>${esc(SW.design().hero_text)}</p>
    <div class="btnrow"><a class="btn light" href="#/login">Log in</a><a class="btn ghost" href="#/signup">Sign up</a><a class="btn ghost" href="#/apply">Apply your school</a></div>
  </div></section>
  ${S.me ? '' : `<section class="section"><div class="wrap"><div class="authgrid ${SW.design().layout === 'stacked' ? 'stacked' : ''}">${SW.welcomePanel()}<div class="card authcard">${SW.loginFormHtml()}</div></div></div></section>`}
  ${feat ? `<section class="section"><div class="wrap"><p class="eyebrow">FEATURED SCHOOL</p><div class="card"><div class="pagehead"><div><h2>${esc(feat.name)}</h2><p class="muted">${esc(feat.description || 'Programming and electronics programmes: Beginner (4 weeks) and Advanced (10 weeks).')}</p></div><a class="btn" href="/s/${encodeURIComponent(feat.slug)}">Visit ${esc(feat.name)}</a></div></div></div></section>` : ''}
  <section class="section white"><div class="wrap"><p class="eyebrow">HOW IT WORKS</p><h2>Everything a school needs, in one place</h2>
    <div class="grid g3">
      <div class="card"><h3>Courses by week</h3><p>Lessons, readings, assignments with rubrics and quizzes arranged week by week, like the classroom you know.</p></div>
      <div class="card"><h3>Cohorts and self-paced</h3><p>Run instructor-led cohorts with attendance and timetables, or let students learn at their own pace.</p></div>
      <div class="card"><h3>Grades and certificates</h3><p>Weighted grades, rubric marking, and numbered certificates with a public verification page.</p></div>
      <div class="card"><h3>Your school, your link</h3><p>Every school gets its own page, branding, people and administrators. Data never mixes between schools.</p></div>
      <div class="card"><h3>Forums and notices</h3><p>Course discussions, announcements and email notifications from no-reply@subwares.com.</p></div>
      <div class="card"><h3>Safe by design</h3><p>Email verification, secure reset links, protected downloads and an audit trail.</p></div>
    </div></div></section>
  <section class="section"><div class="wrap dir"><p class="eyebrow">SCHOOLS</p><h2>Schools on the platform</h2><div class="grid g3">${cards || '<p class="muted">No schools yet.</p>'}</div>
    <p class="muted">Run a school or training centre? <a href="#/apply">Apply to join</a>. Applications are reviewed by the platform owner.</p></div></section>`);
};
R(/^\/schools$/, async () => SW.platformHome());
R(/^\/verify(?:\/(.+))?$/, async (code) => {
  const show = (r) => r;
  SW.render(`<div class="wrap narrow"><h2>Verify a certificate</h2><form data-form="verify"><label>Verification code<input name="code" value="${esc(code || '')}" required placeholder="Paste the code printed on the certificate"></label><button class="btn" type="submit">Verify</button><p class="formmsg"></p></form><div id="vres"></div></div>`);
  if (code) { const f = $('form[data-form=verify]'); f.requestSubmit(); }
});
SW.forms.verify = async (f, m) => {
  const code = SW.formObj(f).code.trim();
  try {
    const r = await api('/certificates/verify?code=' + encodeURIComponent(code));
    const c = r.certificate; SW.msg(m, '');
    $('#vres').innerHTML = `<div class="callout ${r.valid ? '' : 'bad'}"><h3>${r.valid ? 'Valid certificate' : 'This certificate has been revoked'}</h3><p><strong>${esc(c.full_name)}</strong> completed <strong>${esc(c.course_title)}</strong>.</p><p class="meta">Certificate ${esc(c.certificate_number)} · issued ${SW.date(c.issued_at)}</p></div>`;
  } catch (x) { $('#vres').innerHTML = ''; SW.msg(m, x.status === 404 ? 'No certificate matches that code.' : x.message, 'err'); }
};

// school application
R(/^\/apply$/, async () => {
  if (S.slug) return SW.go('#/');
  SW.render(`<div class="wrap narrow"><h2>Apply your school</h2><p class="muted">Tell us about your school. The platform owner reviews each application and you will get an email at no-reply@subwares.com when it is approved. You will be the school administrator.</p>
  <form class="card" data-form="apply"><label>School or training centre name<input name="school_name" required maxlength="120"></label>
  <label>Your full name<input name="admin_name" required maxlength="120" autocomplete="name"></label>
  <label>Your email<input name="email" type="email" required autocomplete="email"></label>
  <label>Password (10+ characters)<input name="password" type="password" minlength="10" required autocomplete="new-password"><span class="help">If you already have a Subwares Learn account, enter its password.</span></label>
  <label>What will you teach? (optional)<textarea name="description" maxlength="600"></textarea></label>
  <label class="hp" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>
  <button class="btn" type="submit">Submit application</button><p class="formmsg"></p></form>
  <p class="muted">Already applied? <a href="#/login">Log in</a> to see its status.</p></div>`);
});
SW.forms.apply = async (f, m) => {
  const d = await post('/schools/apply', SW.formObj(f));
  f.innerHTML = `<div class="callout"><h3>Application received</h3><p>${esc(d.message || 'We will email you when it is reviewed.')}</p></div>`;
};

// ---------- school home ----------
SW.schoolHome = async () => {
  const cfg = S.cfg, s = cfg.school;
  const { courses } = await api('/courses');
  const about = cfg.pages.about;
  const cc = courses.filter((c) => c.status === 'published').map((c) => `<div class="card"><p class="meta">${esc(c.programme_title || '')}</p><h3>${esc(c.title)}</h3><p>${esc(c.summary || '')}</p><p class="meta">${c.duration_weeks ? c.duration_weeks + ' weeks' : ''}</p><a class="btn sm" href="#/c/${esc(c.id)}">View course</a></div>`).join('');
  SW.render(`<section class="hero">${SW.heroWm()}<div class="wrap">
    <p class="eyebrow">${esc(s.name)} · ON SUBWARES LMS</p>
    <h1>${esc(SW.design().hero_title && SW.design().hero_title !== SW.DEF.platform.hero_title ? SW.design().hero_title : 'Welcome to ' + s.name)}</h1>
    <p>${esc((SW.design().hero_text && SW.design().hero_text !== SW.DEF.platform.hero_text ? SW.design().hero_text : '') || s.description || 'Explore our courses and start learning.')}</p>
    <div class="btnrow">${S.me ? '<a class="btn light" href="#/dash">Go to my learning</a>' : '<a class="btn light" href="#/login">Log in</a><a class="btn ghost" href="#/signup">Sign up</a>'}<a class="btn ghost" href="#/courses">Browse courses</a></div>
  </div></section>
  <section class="section"><div class="wrap"><p class="eyebrow">COURSES</p><h2>Programmes and courses</h2><div class="grid g3">${cc || '<p class="muted">No courses published yet.</p>'}</div></div></section>
  ${S.me ? '' : `<section class="section"><div class="wrap"><div class="authgrid ${SW.design().layout === 'stacked' ? 'stacked' : ''}">${SW.welcomePanel()}<div class="card authcard">${SW.loginFormHtml()}</div></div></div></section>`}
  ${about ? `<section class="section white"><div class="wrap"><p class="eyebrow">ABOUT</p><h2>${esc(about.title)}</h2><div class="prose">${SW.paras(about.body)}</div></div></section>` : ''}
  <section class="section"><div class="wrap"><p>Questions? <a href="#/page/contact">Contact us</a>. ${esc(SW.design().footer_note || '')}</p></div></section>`);
};
R(/^\/courses$/, async () => {
  if (!S.slug) return SW.platformHome();
  const { courses } = await api('/courses');
  SW.render(`<div class="wrap"><h2>All courses</h2><div class="grid g3">${courses.map((c) => `<div class="card"><p class="meta">${esc(c.programme_title || '')} ${c.status !== 'published' ? SW.badge(c.status) : ''}</p><h3>${esc(c.title)}</h3><p>${esc(c.summary || '')}</p><a class="btn sm" href="#/c/${esc(c.id)}">Open</a></div>`).join('') || '<p class="muted">No courses yet.</p>'}</div></div>`);
});
R(/^\/page\/([a-z0-9-]+)$/, async (slug) => {
  const p = S.cfg && S.cfg.pages[slug];
  if (!p) return SW.render('<div class="wrap"><h2>Page not found</h2></div>');
  const contact = slug === 'contact';
  SW.render(`<div class="wrap"><h2>${esc(p.title)}</h2><div class="grid g2"><div class="prose">${SW.paras(p.body)}${contact ? `<p><strong>Email:</strong> ${esc(S.cfg.school.contact_email || 'info@subwares.com')}</p>` : ''}</div>
  ${contact ? `<form class="card" data-form="enquiry"><h3>Send an enquiry</h3><label>Your name<input name="name" required maxlength="120"></label><label>Email<input name="email" type="email" required></label><label>Message<textarea name="message" required minlength="10" maxlength="2000"></textarea></label><button class="btn" type="submit">Send</button><p class="formmsg"></p></form>` : ''}</div></div>`);
});
SW.forms.enquiry = async (f, m) => { const d = await post('/enquiries', SW.formObj(f)); f.reset(); SW.msg(m, d.message || 'Thank you. We will reply by email.', 'ok'); };

// ---------- auth ----------
SW.authBox = (inner, tab) => SW.authPage(`<div class="tabs"><a class="${tab === 'login' ? 'on' : ''}" href="#/login">Log in</a>${S.slug ? `<a class="${tab === 'signup' ? 'on' : ''}" href="#/signup">Sign up</a>` : `<a class="${tab === 'signup' ? 'on' : ''}" href="#/signup">Sign up</a>`}</div>${inner}`);
SW.loginFormHtml = () => `<div class="tabs"><a class="on" href="#/login">Log in</a><a href="#/signup">Sign up</a></div><h2>Log in</h2><form data-form="login"><label>Email<input name="email" type="email" autocomplete="username" required></label>
  <label>Password<input name="password" type="password" autocomplete="current-password" required></label>
  <div class="btnrow"><button class="btn" type="submit">Log in</button><a href="#/forgot">Forgot password?</a></div><p class="formmsg" role="alert"></p></form>
  <p class="muted">New here? <a href="#/signup">Create an account</a>.${S.slug ? '' : ' Running a school? <a href="#/apply">Apply here</a>.'}</p>`;
R(/^\/login$/, async () => {
  if (S.me) return SW.afterLogin();
  SW.authPage(SW.loginFormHtml());
});
SW.forms.login = async (f, m) => { await post('/auth/login', SW.formObj(f)); await SW.refreshMe(); SW.header(); await SW.afterLogin(); };
SW.afterLogin = async () => {
  if (S.blocked) { try { S.cfg = await api('/config'); S.blocked = null; SW.theme(SW.design()); } catch { /* still closed */ } }
  if (S.slug) {
    if (S.access && S.access.role) return SW.go(SW.isManager() && S.access.role !== 'school_admin' && false ? '#/admin' : '#/dash');
    return SW.go('#/dash');
  }
  if (S.me.role === 'owner') return SW.go('#/owner');
  const { schools } = await api('/me/schools');
  if (schools.length === 1) { location.href = '/s/' + encodeURIComponent(schools[0].slug); return; }
  SW.render(`<div class="wrap narrow"><h2>Choose your school</h2>${schools.length ? schools.map((s) => `<div class="card"><h3>${esc(s.name)}</h3><p class="meta">${esc(s.school_role.replace('_', ' '))} ${SW.badge(s.status)}</p><a class="btn sm" href="/s/${encodeURIComponent(s.slug)}">Open</a></div>`).join('') : '<p>You have not joined a school yet. Open a school page and sign up there.</p><p><a class="btn" href="#/schools">Browse schools</a></p>'}</div>`);
};
R(/^\/owner-login$/, async () => { if (S.me && S.me.role === 'owner') return SW.go('#/owner'); SW.go('#/login'); });
R(/^\/signup$/, async () => {
  if (S.me) return SW.afterLogin();
  if (!S.slug) {
    const p = await api('/platform/public');
    return SW.authBox(`<h2>Sign up</h2><p>Accounts are created on your school's page. Choose your school:</p>${p.schools.map((s) => `<p><a class="btn line" href="/s/${encodeURIComponent(s.slug)}#/signup">${esc(s.name)}</a></p>`).join('')}<p class="muted">Want to run your own school? <a href="#/apply">Apply here</a>.</p>`, 'signup');
  }
  SW.authBox(`<h2>Create your account</h2><p class="muted">Joining <strong>${esc(S.cfg.school.name)}</strong></p>
  <form data-form="signup"><label>Full name<input name="full_name" required maxlength="120" autocomplete="name"></label>
  <label>Email<input name="email" type="email" required autocomplete="email"></label>
  <label>Password (10+ characters)<input name="password" type="password" minlength="10" required autocomplete="new-password"></label>
  <label>I am joining as<select name="role" id="roleSel"><option value="student">A student</option><option value="instructor">An instructor (needs approval)</option></select></label>
  <div id="instFields" class="hidden"><label>Qualifications<input name="qualifications" maxlength="500"></label><label>Skills<input name="skills" maxlength="500"></label><label>Courses you can teach<input name="proposed_courses" maxlength="500"></label><label>Teaching experience<textarea name="experience" maxlength="1500"></textarea></label></div>
  <button class="btn" type="submit">Sign up</button><p class="formmsg"></p></form>
  <p class="muted">Already have an account? <a href="#/login">Log in</a>.</p>`, 'signup');
  $('#roleSel').addEventListener('change', (e) => $('#instFields').classList.toggle('hidden', e.target.value !== 'instructor'));
});
SW.forms.signup = async (f, m) => {
  const v = SW.formObj(f), d = await post('/auth/register', v);
  await post('/auth/login', { email: v.email, password: v.password });
  await SW.refreshMe(); SW.header(); SW.toast(d.message || 'Account created.'); SW.go('#/dash');
};
R(/^\/forgot$/, async () => SW.authBox(`<h2>Reset your password</h2><p class="muted">Enter your account email. We will send a reset link from no-reply@subwares.com. It works for one hour.</p>
  <form data-form="forgot"><label>Email<input name="email" type="email" required autocomplete="username"></label><button class="btn" type="submit">Send reset link</button><p class="formmsg"></p></form><p><a href="#/login">Back to log in</a></p>`, 'login'));
SW.forms.forgot = async (f, m) => { const d = await post('/auth/forgot', SW.formObj(f)); SW.msg(m, d.message, 'ok'); };
SW.viewReset = async (token) => {
  SW.header();
  SW.render(`<div class="wrap narrow"><div class="card"><h2>Choose a new password</h2><form data-form="reset"><input type="hidden" name="token" value="${esc(token)}"><label>New password (10+ characters)<input name="password" type="password" minlength="10" required autocomplete="new-password"></label><label>Repeat password<input name="again" type="password" minlength="10" required autocomplete="new-password"></label><button class="btn" type="submit">Save password</button><p class="formmsg"></p></form></div></div>`);
};
SW.forms.reset = async (f, m) => {
  const v = SW.formObj(f); if (v.password !== v.again) throw new Error('The two passwords do not match.');
  await post('/auth/reset', { token: v.token, password: v.password });
  history.replaceState(null, '', location.pathname); SW.toast('Password changed. Please log in.'); SW.go('#/login');
};
SW.viewVerify = async (token) => {
  SW.header();
  SW.render('<div class="wrap narrow"><div class="card"><h2>Verifying your email…</h2></div></div>');
  try { await post('/auth/verify-email', { token }); await SW.refreshMe(); SW.render('<div class="wrap narrow"><div class="callout"><h3>Email verified</h3><p>Thank you. Your email address is confirmed.</p></div><p><a class="btn" href="#/dash">Continue</a></p></div>'); }
  catch (x) { SW.render(`<div class="wrap narrow"><div class="callout bad"><h3>Could not verify</h3><p>${esc(x.message)}</p></div></div>`); }
  history.replaceState(null, '', location.pathname);
};
R(/^\/profile$/, async () => {
  if (!SW.needLogin()) return;
  const u = S.me;
  SW.render(`<div class="wrap narrow"><h2>My profile</h2>
  <form class="card" data-form="profile"><label>Full name<input name="full_name" value="${esc(u.full_name)}" required></label><p class="meta">Email: ${esc(u.email)} ${u.email_verified ? SW.badge('verified') : '<span class="badge pending">not verified</span> <button class="linkbtn" type="button" data-act="resend-verify">Resend verification email</button>'}</p><button class="btn" type="submit">Save</button><p class="formmsg"></p></form>
  <form class="card" data-form="password"><h3>Change password</h3><label>Current password<input name="current" type="password" required autocomplete="current-password"></label><label>New password (10+ characters)<input name="password" type="password" minlength="10" required autocomplete="new-password"></label><button class="btn" type="submit">Change password</button><p class="formmsg"></p></form></div>`);
});
SW.forms.profile = async (f, m) => { await patch('/auth/profile', SW.formObj(f)); await SW.refreshMe(); SW.header(); SW.msg(m, 'Saved.', 'ok'); };
SW.forms.password = async (f, m) => { const v = SW.formObj(f); await post('/auth/password', { current: v.current, password: v.password }); f.reset(); SW.msg(m, 'Password changed.', 'ok'); };
SW.acts['resend-verify'] = async () => { const d = await post('/auth/resend-verification'); SW.toast(d.message || 'Verification email sent.'); };

// ---------- certificate (printable) ----------
R(/^\/cert\/(.+)$/, async (id) => {
  if (!SW.needLogin()) return;
  const { certificates } = await api('/me/certificates');
  const c = certificates.find((x) => x.id === id);
  if (!c) return SW.render('<div class="wrap"><h2>Certificate not found</h2></div>');
  const link = location.origin + '/#/verify/' + c.verification_code;
  SW.render(`<div class="wrap"><div class="btnrow noprint"><button class="btn" data-act="print">Print or save as PDF</button><a class="btn line" href="#/dash">Back</a></div>
  <div class="cert ${c.status === 'issued' ? '' : 'revoked'}"><p class="eyebrow">${esc(c.school_name)}</p><h1>Certificate of Completion</h1><p>This certifies that</p><div class="who">${esc(c.full_name)}</div>
  <p>has successfully completed</p><h2>${esc(c.course_title)}</h2>${c.final_score != null ? `<p>Final result: <strong>${SW.pct(c.final_score)}</strong></p>` : ''}
  <p>Issued ${SW.date(c.issued_at)}</p><p class="code">Certificate no. ${esc(c.certificate_number)}<br>Verify at ${esc(link)}<br>Verification code: ${esc(c.verification_code)}</p></div></div>`);
});
SW.acts.print = () => window.print();
