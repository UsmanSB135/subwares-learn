'use strict';
// School administration, the Design editor, and the platform owner console.
(() => {
const { S, esc, api, post, patch, put, del, R, badge, date, dt, paras } = SW;
const A = SW.acts, F = SW.forms;

// ---------- design editor (shared by school admins and the platform owner) ----------
const designForm = (kind, d, hasLogo) => {
  const t = (n, l, v, rows, help) => `<label>${l}<textarea name="${n}" rows="${rows || 3}">${esc(v || '')}</textarea>${help ? `<span class="help">${help}</span>` : ''}</label>`;
  return `<form class="card" data-form="design" data-kind="${kind}"><h3>${kind === 'platform' ? 'Design the Subwares LMS landing and login page' : 'Design your school pages'}</h3>
  <p class="muted">These settings control the colours, logo, welcome text and login instructions that visitors see${kind === 'platform' ? ' on learn.subwares.com' : ' on your school page'}. Changes apply as soon as you save.</p>
  <div class="swatchrow"><label>Main colour (header, hero)<input type="color" name="primary" value="${esc(d.primary)}" data-live="--navy"></label><label>Accent colour (buttons, links)<input type="color" name="accent" value="${esc(d.accent)}" data-live="--teal"></label></div>
  <label>Logo (PNG, JPG or WebP, under 400 KB)<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"><span class="help">${hasLogo ? 'A custom logo is set.' : kind === 'platform' || S.cfg && S.cfg.is_default_school ? 'The Subwares Solutions logo is used by default.' : 'No logo yet; the school name is shown.'}</span></label>
  ${hasLogo ? '<label class="chk"><input type="checkbox" name="remove_logo">Remove the custom logo</label>' : ''}
  <div class="row2"><label>Layout of welcome and login<select name="layout"><option value="split" ${d.layout === 'split' ? 'selected' : ''}>Side by side</option><option value="stacked" ${d.layout === 'stacked' ? 'selected' : ''}>Welcome above login</option></select></label>
  <label class="chk"><input type="checkbox" name="watermark" ${d.watermark ? 'checked' : ''}>Show the logo as a faint watermark</label></div>
  <label>Headline on the landing page<input name="hero_title" value="${esc(d.hero_title)}" maxlength="120"></label>${t('hero_text', 'Sub-headline', d.hero_text, 2)}
  <label>Welcome title<input name="welcome_title" value="${esc(d.welcome_title)}" maxlength="120"></label>${t('welcome_text', 'Welcome message (about the school or platform)', d.welcome_text, 5)}
  ${t('student_notes', 'Instructions for students (one step per line)', d.student_notes, 5)}${t('instructor_notes', 'Instructions for instructors (one step per line)', d.instructor_notes, 4)}
  <label>Note under the instructions (help contact, etc.)<input name="login_note" value="${esc(d.login_note)}" maxlength="600"></label><label>Closing line<input name="footer_note" value="${esc(d.footer_note)}" maxlength="400"></label>
  <div class="btnrow"><button class="btn" type="submit">Save design</button><a class="btn line" href="${kind === 'platform' ? '/#/login' : '#/login'}" target="_blank" rel="noopener">Preview login page ↗</a><button class="btn line" type="button" data-act="design-reset" data-kind="${kind}">Reset text to defaults</button></div><p class="formmsg"></p></form>`;
};
document.addEventListener('input', (e) => { const l = e.target.dataset && e.target.dataset.live; if (l) { SW.theme({ primary: $v('primary'), accent: $v('accent') }); } });
const $v = (n) => document.querySelector(`form[data-form=design] [name=${n}]`).value;
F.design = async (f, m) => {
  const v = SW.formObj(f), kind = f.dataset.kind, body = { primary: v.primary, accent: v.accent, layout: v.layout, watermark: !!f.elements.watermark.checked };
  for (const k of ['hero_title', 'hero_text', 'welcome_title', 'welcome_text', 'student_notes', 'instructor_notes', 'login_note', 'footer_note']) body[k] = v[k];
  const file = f.elements.logo.files[0];
  if (file) { if (file.size > 400000) throw new Error('The logo must be under 400 KB.'); body.logo = { name: file.name, data: await SW.readFile(file) }; }
  if (f.elements.remove_logo && f.elements.remove_logo.checked) body.remove_logo = true;
  await put(kind === 'platform' ? '/platform/design' : '/school/design', body);
  S.logoV = Date.now();
  if (kind === 'platform') S.platform = await api('/platform/public'); else S.cfg = await api('/config');
  SW.theme(SW.design()); SW.header(); SW.msg(m, 'Saved. Your changes are live.', 'ok');
};
A['design-reset'] = (el) => SW.confirm({ title: 'Reset text', text: 'Clear the welcome text, instructions and headlines so the defaults are used again? Colours and logo are kept.', yes: 'Reset', onYes: async () => {
  await put(el.dataset.kind === 'platform' ? '/platform/design' : '/school/design', { hero_title: '', hero_text: '', welcome_title: '', welcome_text: '', student_notes: '', instructor_notes: '', login_note: '', footer_note: '' });
  if (el.dataset.kind === 'platform') S.platform = await api('/platform/public'); else S.cfg = await api('/config');
  SW.route(); } });

// ---------- school administration ----------
const TABS = [['', 'Overview'], ['people', 'People'], ['enrol', 'Enrolments'], ['courses', 'Courses'], ['reports', 'Reports'], ['design', 'Design'], ['pages', 'Pages'], ['enquiries', 'Enquiries'], ['settings', 'Settings']];
const adminShell = (tab, inner) => SW.render(`<div class="wrap"><h2>Administration</h2><div class="tabs">${TABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/admin${k ? '/' + k : ''}">${l}</a>`).join('')}</div>${inner}</div>`);
const guard = () => SW.needLogin() && (SW.isManager() || (SW.go('#/dash'), false));
R(/^\/admin(?:\/([a-z]+))?$/, async (tab = '') => {
  if (!guard()) return;
  const fn = ADMIN[tab]; if (!fn) return SW.go('#/admin');
  await fn();
});
const ADMIN = {};
ADMIN[''] = async () => {
  const d = await api('/dashboard'), s = d.stats;
  adminShell('', `<div class="grid g4"><div class="card stat"><b>${s.students}</b><span>Students</span></div><div class="card stat"><b>${s.instructors}</b><span>Instructors</span></div><div class="card stat"><b>${s.courses}</b><span>Courses</span></div><a class="card stat ${s.enrollments_pending ? 'alert' : ''}" href="#/admin/enrol"><b>${s.enrollments_pending}</b><span>Applications to review</span></a></div>
  <p class="notice">Your school link: <strong>${esc(d.share_url)}</strong></p>
  <div class="grid g2"><div class="card"><h3>Announcement</h3><form data-form="announce"><label>Title<input name="title" required></label><label>Message<textarea name="body" required></textarea></label><button class="btn" type="submit">Post to everyone</button><p class="formmsg"></p></form></div>
  <div class="card"><h3>Recent announcements</h3>${d.announcements.map((a) => `<div class="thread"><strong>${esc(a.title)}</strong><div class="meta">${date(a.created_at)}</div></div>`).join('') || '<p class="muted">None yet.</p>'}</div></div>`);
};
F.announce = async (f, m) => { await post('/announcements', SW.formObj(f)); f.reset(); SW.msg(m, 'Posted and sent to your school.', 'ok'); };

ADMIN.people = async () => {
  const [p, d] = await Promise.all([api('/school/people'), api('/dashboard')]);
  const apps = d.applications.filter((a) => a.status === 'pending');
  S.people = p.people;
  adminShell('people', `${apps.length ? `<h3>Instructor applications</h3>${apps.map((a) => `<div class="card"><strong>${esc(a.full_name)}</strong> <span class="meta">${esc(a.email)}</span><p>${esc(a.qualifications || '')} ${esc(a.skills || '')}<br>${esc(a.proposed_courses || '')}</p><p>${esc(a.experience || '')}</p><button class="btn sm" data-act="app" data-id="${esc(a.id)}" data-status="approved">Approve</button> <button class="btn sm line" data-act="app" data-id="${esc(a.id)}" data-status="rejected">Reject</button></div>`).join('')}` : ''}
  <div class="pagehead"><h3>People ${p.limit ? `<span class="meta">(student limit ${p.limit})</span>` : ''}</h3><div class="btnrow"><button class="btn sm" data-act="add-people">Add or import people</button><button class="btn sm line" data-act="people-csv">Download CSV</button></div></div>
  <div class="tablewrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>${p.people.map((u) => `<tr><td>${esc(u.full_name)}</td><td>${esc(u.email)} ${u.email_verified ? '' : '<span class="badge pending">unverified</span>'}</td><td>${esc(u.school_role.replace('_', ' '))}</td><td>${badge(u.status)}</td><td><button class="btn sm line" data-act="edit-person" data-id="${esc(u.id)}">Change</button></td></tr>`).join('')}</tbody></table></div>`);
};
A.app = async (el) => { await patch('/admin/instructor-applications/' + el.dataset.id, { status: el.dataset.status }); SW.route(); };
A['people-csv'] = () => SW.csv([['Name', 'Email', 'Role', 'Status'], ...S.people.map((u) => [u.full_name, u.email, u.school_role, u.status])], 'people.csv');
A['edit-person'] = (el) => { const u = S.people.find((x) => x.id === el.dataset.id); SW.formModal({ title: u.full_name, fields: [{ name: 'school_role', type: 'select', label: 'Role', value: u.school_role, options: ['student', 'instructor', 'school_admin'] }, { name: 'status', type: 'select', label: 'Status', value: u.status, options: ['active', 'suspended', 'removed'] }], onSubmit: async (v) => { await patch('/school/people/' + u.id, v); SW.route(); } }); };
const parseCsv = (t) => { const rows = String(t).trim().split(/\r?\n/).map((l) => l.split(',').map((x) => x.trim().replace(/^"|"$/g, ''))); const head = rows[0].map((x) => x.toLowerCase()); const has = head.includes('email'); const body = has ? rows.slice(1) : rows; const ix = (k, d) => (has && head.includes(k) ? head.indexOf(k) : d); return body.filter((r) => r.length > 1 || r[0]).map((r) => ({ name: r[ix('name', 0)] || '', email: r[ix('email', 1)] || '', role: (r[ix('role', 2)] || 'student').toLowerCase() })); };
A['add-people'] = () => SW.formModal({ title: 'Add or import people', wide: true, submit: 'Add and email invitations', fields: [{ name: 'csv', type: 'textarea', rows: 8, label: 'One person per line: name, email, role', placeholder: 'Ada Obi, ada@example.com, student\nBako Musa, bako@example.com, instructor', help: 'Role is student, instructor or school_admin. A header row (name,email,role) is fine. Each new person gets an email from no-reply@subwares.com to choose a password.' }, { name: 'file', type: 'file', label: 'Or choose a .csv file', accept: '.csv,text/csv' }],
  onSubmit: async (v) => { let txt = v.csv; if (v.file) txt = await v.file.text(); if (!String(txt).trim()) throw new Error('Enter at least one person.'); const r = await post('/school/people/import', { rows: parseCsv(txt) }); const ok = r.results.filter((x) => x.ok).length, bad = r.results.filter((x) => !x.ok); SW.toast(`${ok} added${bad.length ? ', ' + bad.length + ' skipped: ' + bad.map((b) => b.email + ' (' + b.reason + ')').join('; ') : ''}${r.mail ? '' : '. Email is not set up, so ask people to use Forgot password.'}`); SW.route(); } });

ADMIN.enrol = async () => {
  const d = await api('/admin/enrollments'); S.enr = d.enrollments;
  adminShell('enrol', `<div class="pagehead"><h3>Enrolments</h3><div class="btnrow"><button class="btn sm" data-act="enrol-student">Enrol a student</button><button class="btn sm line" data-act="enr-csv">Download CSV</button></div></div><div class="tablewrap"><table><thead><tr><th>Student</th><th>Course</th><th>Cohort</th><th>Status</th><th>Notes</th><th></th></tr></thead><tbody>${d.enrollments.map((e) => `<tr><td>${esc(e.full_name)}<div class="meta">${esc(e.email)}</div></td><td>${esc(e.course_title)}${e.prerequisite_course_id && !e.prereq_met ? '<div class="meta"><span class="badge pending">prerequisite not met</span></div>' : ''}</td><td>${esc(e.cohort_name || '–')}</td><td>${badge(e.status)}</td><td class="meta">${esc(e.note || '')}</td><td>${e.status === 'pending' ? `<button class="btn sm" data-act="approve-enr" data-id="${esc(e.id)}">Approve</button> <button class="btn sm line" data-act="reject-enr" data-id="${esc(e.id)}">Reject</button>` : `<button class="btn sm line" data-act="approve-enr" data-id="${esc(e.id)}">Move cohort</button>`}</td></tr>`).join('') || '<tr><td>No enrolments yet.</td></tr>'}</tbody></table></div>`);
};
A['enr-csv'] = () => SW.csv([['Student', 'Email', 'Course', 'Cohort', 'Status'], ...S.enr.map((e) => [e.full_name, e.email, e.course_title, e.cohort_name || '', e.status])], 'enrolments.csv');
A['approve-enr'] = async (el) => {
  const e = S.enr.find((x) => x.id === el.dataset.id), { cohorts } = await api(`/courses/${e.course_id}/cohorts`);
  SW.formModal({ title: 'Approve: ' + e.full_name, fields: [{ name: 'cohort_id', type: 'select', label: 'Place in cohort (optional)', value: e.cohort_id || '', options: [['', 'Self-paced, no cohort'], ...cohorts.filter((c) => c.status === 'active').map((c) => [c.id, `${c.name} (${c.students}${c.capacity ? '/' + c.capacity : ''})`])] }], submit: 'Approve', onSubmit: async (v) => { await patch('/admin/enrollments/' + e.id, { status: 'approved', cohort_id: v.cohort_id || undefined }); SW.route(); } });
};
A['reject-enr'] = async (el) => { await patch('/admin/enrollments/' + el.dataset.id, { status: 'rejected' }); SW.route(); };
A['enrol-student'] = async () => {
  const [p, d] = await Promise.all([api('/school/people'), api('/dashboard')]);
  SW.formModal({ title: 'Enrol a student', fields: [{ name: 'student_id', type: 'select', label: 'Student', options: p.people.filter((x) => x.school_role === 'student' && x.status === 'active').map((x) => [x.id, `${x.full_name} (${x.email})`]) }, { name: 'course_id', type: 'select', label: 'Course', options: d.courses.map((c) => [c.id, c.title]) }, { name: 'cohort_id', label: 'Cohort ID (optional, from the course Cohorts tab)' }], submit: 'Enrol', onSubmit: async (v) => { await post('/admin/enroll', { ...v, cohort_id: v.cohort_id || undefined }); SW.route(); } });
};

ADMIN.courses = async () => {
  const d = await api('/dashboard'); S.dash = d;
  adminShell('courses', `<div class="pagehead"><h3>Courses</h3><div class="btnrow"><button class="btn sm" data-act="new-course">New course</button><button class="btn sm line" data-act="new-prog">New programme</button><button class="btn sm line" data-act="assign-inst">Assign instructor</button></div></div>
  <div class="tablewrap"><table><thead><tr><th>Course</th><th>Weeks</th><th>Status</th><th></th></tr></thead><tbody>${d.courses.map((c) => `<tr><td><a href="#/c/${esc(c.id)}">${esc(c.title)}</a></td><td>${c.duration_weeks || ''}</td><td>${badge(c.status)}</td><td><a class="btn sm line" href="#/c/${esc(c.id)}/settings">Settings</a> <a class="btn sm line" href="#/c/${esc(c.id)}/cohorts">Cohorts</a> <a class="btn sm line" href="#/c/${esc(c.id)}/certs">Certificates</a></td></tr>`).join('')}</tbody></table></div>
  <p class="muted">Open a course to edit its weeks, lessons, assignments and quizzes.</p>`);
};
A['new-course'] = () => SW.formModal({ title: 'New course', fields: [{ name: 'title', label: 'Title', required: true }, { name: 'summary', label: 'Summary' }, { name: 'description', type: 'textarea', label: 'Description' }, { name: 'programme_id', type: 'select', label: 'Programme', options: [['', 'None'], ...S.dash.programmes.map((p) => [p.id, p.title])] }, { name: 'duration_weeks', type: 'number', label: 'Duration (weeks)', value: 4 }, { name: 'status', type: 'select', label: 'Status', options: ['draft', 'published'] }], onSubmit: async (v) => { const r = await post('/courses', v); SW.go('#/c/' + r.id); } });
A['new-prog'] = () => SW.formModal({ title: 'New programme', fields: [{ name: 'title', label: 'Title', required: true }, { name: 'description', type: 'textarea', label: 'Description' }, { name: 'duration_weeks', type: 'number', label: 'Duration (weeks)' }], onSubmit: async (v) => { await post('/programmes', v); SW.route(); } });
A['assign-inst'] = () => SW.formModal({ title: 'Assign instructor to a course', fields: [{ name: 'course_id', type: 'select', label: 'Course', options: S.dash.courses.map((c) => [c.id, c.title]) }, { name: 'instructor_id', type: 'select', label: 'Instructor', options: S.dash.instructors.map((i) => [i.id, `${i.full_name} (${i.email})`]) }], onSubmit: async (v) => { await post('/admin/assign-instructor', v); SW.toast('Assigned.'); } });

ADMIN.reports = async () => {
  const d = await api('/reports/summary'); S.rep = d;
  adminShell('reports', `<div class="pagehead"><h3>Reports</h3><button class="btn sm line" data-act="rep-csv">Download CSV</button></div><div class="tablewrap"><table><thead><tr><th>Course</th><th class="num">Enrolled</th><th class="num">Pending</th><th class="num">To grade</th><th class="num">Avg assignment</th><th class="num">Certificates</th></tr></thead><tbody>${d.courses.map((c) => `<tr><td>${esc(c.title)}</td><td class="num">${c.enrolled}</td><td class="num">${c.pending}</td><td class="num">${c.to_grade}</td><td class="num">${c.avg_assignment ?? '–'}${c.avg_assignment != null ? '%' : ''}</td><td class="num">${c.certificates}</td></tr>`).join('')}</tbody></table></div>
  <h3>Instructors</h3><div class="tablewrap"><table><thead><tr><th>Instructor</th><th class="num">Courses</th><th class="num">Submissions graded</th></tr></thead><tbody>${d.instructors.map((i) => `<tr><td>${esc(i.full_name)}</td><td class="num">${i.courses}</td><td class="num">${i.graded}</td></tr>`).join('') || '<tr><td>None</td></tr>'}</tbody></table></div>`);
};
A['rep-csv'] = () => SW.csv([['Course', 'Enrolled', 'Pending', 'To grade', 'Avg assignment %', 'Certificates'], ...S.rep.courses.map((c) => [c.title, c.enrolled, c.pending, c.to_grade, c.avg_assignment ?? '', c.certificates])], 'report.csv');

ADMIN.design = async () => { S.cfg = await api('/config'); adminShell('design', designForm('school', SW.design(), S.cfg.school.has_logo)); };

ADMIN.pages = async () => {
  const cfg = await api('/config'); S.cfg = cfg;
  adminShell('pages', `<div class="pagehead"><h3>Website pages</h3><button class="btn sm" data-act="new-page">New page</button></div>${Object.entries(cfg.pages).map(([slug, p]) => `<div class="card"><div class="pagehead"><div><h4>${esc(p.title)}</h4><p class="meta">#/page/${esc(slug)}</p></div><div class="btnrow"><button class="btn sm line" data-act="edit-page" data-slug="${esc(slug)}">Edit</button>${['about', 'contact'].includes(slug) ? '' : `<button class="btn sm line" data-act="del-page" data-slug="${esc(slug)}">Delete</button>`}</div></div></div>`).join('')}`);
};
const pageForm = (slug, p) => SW.formModal({ title: slug ? 'Edit page' : 'New page', wide: true, fields: [...(slug ? [] : [{ name: 'slug', label: 'Page address (letters, numbers, hyphens)', required: true, placeholder: 'faq' }]), { name: 'title', label: 'Title', value: p && p.title, required: true }, { name: 'body', type: 'textarea', rows: 12, label: 'Content (blank line between paragraphs)', value: p && p.body }], onSubmit: async (v) => { await put('/school/pages/' + (slug || v.slug), { title: v.title, body: v.body }); S.cfg = await api('/config'); SW.route(); } });
A['new-page'] = () => pageForm();
A['edit-page'] = (el) => pageForm(el.dataset.slug, S.cfg.pages[el.dataset.slug]);
A['del-page'] = (el) => SW.confirm({ title: 'Delete page', text: 'Delete this page?', danger: true, yes: 'Delete', onYes: async () => { await del('/school/pages/' + el.dataset.slug); S.cfg = await api('/config'); SW.route(); } });

ADMIN.enquiries = async () => {
  const d = await api('/school/enquiries');
  adminShell('enquiries', `<h3>Enquiries</h3>${d.enquiries.map((e) => `<div class="thread"><strong>${esc(e.name)}</strong> <span class="meta">${esc(e.email)} · ${dt(e.created_at)}</span>${badge(e.status)}${paras(e.message)}${e.status === 'new' ? `<button class="btn sm line" data-act="enq-done" data-id="${esc(e.id)}">Mark handled</button>` : ''}</div>`).join('') || '<p class="muted">No enquiries.</p>'}`);
};
A['enq-done'] = async (el) => { await patch('/admin/enquiries/' + el.dataset.id); SW.route(); };

ADMIN.settings = async () => {
  const cfg = await api('/config'), s = cfg.school;
  adminShell('settings', `<form class="card" data-form="school-settings"><h3>School details</h3><label>School name<input name="name" value="${esc(s.name)}" required></label><label>Short description<textarea name="description" maxlength="500">${esc(s.description || '')}</textarea></label><label>Contact email<input name="contact_email" type="email" value="${esc(s.contact_email || '')}"></label><button class="btn" type="submit">Save</button><p class="formmsg"></p></form>
  <p class="notice">Colours, logo and welcome text are in the <a href="#/admin/design">Design</a> tab.</p>`);
};
F['school-settings'] = async (f, m) => { await patch('/school', SW.formObj(f)); S.cfg = await api('/config'); SW.header(); SW.msg(m, 'Saved.', 'ok'); };

// ---------- platform owner console ----------
const OTABS = [['', 'Overview'], ['schools', 'Schools'], ['users', 'Users'], ['design', 'Design'], ['activity', 'Activity']];
const ownerShell = (tab, inner) => SW.render(`<div class="wrap"><h2>Platform owner</h2><div class="tabs">${OTABS.map(([k, l]) => `<a class="${tab === k ? 'on' : ''}" href="#/owner${k ? '/' + k : ''}">${l}</a>`).join('')}</div>${inner}</div>`);
const OWN = {};
R(/^\/owner(?:\/([a-z]+))?(?:\/(.+))?$/, async (tab = '', id) => {
  if (!SW.needLogin()) return;
  if (S.me.role !== 'owner') return SW.go('#/');
  const fn = OWN[tab]; if (!fn) return SW.go('#/owner'); await fn(id);
});
const bars = (rows) => { const max = Math.max(1, ...rows.map((r) => r.n)); return `<div class="bars">${rows.map((r) => `<i class="h${Math.max(1, Math.round((r.n / max) * 10))}" title="${esc(r.d)}: ${r.n}"></i>`).join('') || ''}</div>`; };
OWN[''] = async () => {
  const d = await api('/platform/overview');
  ownerShell('', `${d.schools.pending ? `<div class="callout warn"><strong>${d.schools.pending} school application(s) waiting.</strong> <a href="#/owner/schools">Review</a></div>` : ''}
  <div class="grid g4">${[['Active schools', d.schools.active], ['Pending', d.schools.pending], ['Suspended', d.schools.suspended], ['Users', d.users], ['Students', d.students], ['Instructors', d.instructors], ['Courses', d.courses], ['Enrolments', d.enrolments], ['Certificates', d.certificates], ['Submissions', d.submissions]].map(([l, n]) => `<div class="card stat"><b>${n}</b><span>${l}</span></div>`).join('')}</div>
  <div class="grid g2"><div class="card"><h4>New sign-ups, last 30 days</h4>${bars(d.signups)}</div><div class="card"><h4>School applications, last 30 days</h4>${bars(d.applications)}</div></div>`);
};
OWN.schools = async () => {
  const { schools } = await api('/platform/schools'); S.schools = schools;
  ownerShell('schools', `<div class="pagehead"><h3>Schools</h3><button class="btn sm" data-act="new-school">Create a school</button></div><div class="tablewrap"><table><thead><tr><th>School</th><th>Admin</th><th class="num">Students</th><th>Status</th><th></th></tr></thead><tbody>${schools.map((s) => `<tr><td><strong>${esc(s.name)}</strong><div class="meta">/s/${esc(s.slug)}</div></td><td>${esc(s.admin_name || '')}<div class="meta">${esc(s.admin_email || '')}</div></td><td class="num">${s.students ?? ''}${s.student_limit ? '/' + s.student_limit : ''}</td><td>${badge(s.status)}</td><td><a class="btn sm line" href="#/owner/school/${esc(s.id)}">Open</a> ${s.status === 'pending' ? `<button class="btn sm" data-act="school-status" data-id="${esc(s.id)}" data-status="active">Approve</button>` : s.status === 'active' ? `<button class="btn sm line" data-act="school-status" data-id="${esc(s.id)}" data-status="suspended">Suspend</button>` : `<button class="btn sm" data-act="school-status" data-id="${esc(s.id)}" data-status="active">Activate</button>`}</td></tr>`).join('')}</tbody></table></div>`);
};
A['school-status'] = async (el) => { await patch('/platform/schools/' + el.dataset.id, { status: el.dataset.status }); SW.route(); };
A['new-school'] = () => SW.formModal({ title: 'Create a school', fields: [{ name: 'name', label: 'School name', required: true }, { name: 'admin_email', label: 'Administrator email (must already have an account)', type: 'email' }, { name: 'contact_email', label: 'Contact email', type: 'email' }, { name: 'description', type: 'textarea', label: 'Description' }], onSubmit: async (v) => { const r = await post('/platform/schools', v); SW.toast('Created: ' + r.share_url); SW.route(); } });
OWN.school = async (id) => {
  const d = await api('/platform/schools/' + id), s = d.school;
  ownerShell('schools', `<p><a href="#/owner/schools">← Schools</a></p><div class="pagehead"><div><h3>${esc(s.name)} ${badge(s.status)}</h3><p class="meta">${esc(d.school.share_url)}</p></div><a class="btn" href="${esc('/s/' + s.slug)}">Open school</a></div>
  <div class="grid g4">${Object.entries(d.counts).map(([k, n]) => `<div class="card stat"><b>${n}</b><span>${esc(k)}</span></div>`).join('')}</div>
  <form class="card" data-form="school-limits" data-id="${esc(s.id)}"><h4>Plan settings</h4><div class="row2"><label>School name<input name="name" value="${esc(s.name)}"></label><label>Student limit (blank for none)<input name="student_limit" type="number" min="0" value="${s.student_limit || ''}"></label></div><label>Private notes<textarea name="notes">${esc(s.notes || '')}</textarea></label><button class="btn" type="submit">Save</button><p class="formmsg"></p></form>
  <h4>Administrators</h4><div class="tablewrap"><table><tbody>${d.admins.map((a) => `<tr><td>${esc(a.full_name)}</td><td>${esc(a.email)}</td><td><button class="btn sm line" data-act="send-reset" data-id="${esc(a.id)}">Send reset link</button></td></tr>`).join('')}</tbody></table></div>
  <h4>Recent activity</h4><div class="tablewrap"><table><tbody>${d.activity.map((a) => `<tr><td>${dt(a.created_at)}</td><td>${esc(a.actor || '')}</td><td>${esc(a.action)}</td><td class="meta">${esc(a.details || '')}</td></tr>`).join('')}</tbody></table></div>`);
};
F['school-limits'] = async (f, m) => { await patch(`/platform/schools/${f.dataset.id}/settings`, SW.formObj(f)); SW.msg(m, 'Saved.', 'ok'); };
A['send-reset'] = async (el) => { const r = await post(`/platform/users/${el.dataset.id}/reset-link`); SW.toast(r.message); };
OWN.users = async () => {
  const d = await api('/platform/users'); S.users = d.users;
  ownerShell('users', `<h3>Users</h3><form data-form="usersearch" class="btnrow"><input name="q" placeholder="Search name or email" id="uq"><button class="btn sm" type="submit">Search</button></form><div class="tablewrap" id="utable">${usersTable(d.users)}</div>`);
};
const usersTable = (us) => `<table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>${us.map((u) => `<tr><td>${esc(u.full_name)}</td><td>${esc(u.email)} ${u.email_verified ? '' : '<span class="badge pending">unverified</span>'}</td><td>${esc(u.role)}</td><td>${badge(u.status)}</td><td>${u.role === 'owner' ? '' : `<button class="btn sm line" data-act="send-reset" data-id="${esc(u.id)}">Reset link</button> <button class="btn sm line" data-act="user-status" data-id="${esc(u.id)}" data-status="${u.status === 'active' ? 'suspended' : 'active'}">${u.status === 'active' ? 'Suspend' : 'Reactivate'}</button>`}</td></tr>`).join('')}</tbody></table>`;
F.usersearch = async (f) => { const d = await api('/platform/users?q=' + encodeURIComponent(SW.formObj(f).q)); document.getElementById('utable').innerHTML = usersTable(d.users); };
A['user-status'] = async (el) => { await patch('/platform/users/' + el.dataset.id, { status: el.dataset.status }); SW.route(); };
OWN.design = async () => { S.platform = await api('/platform/public'); ownerShell('design', designForm('platform', SW.design(), S.platform.has_logo)); };
OWN.activity = async () => { const d = await api('/platform/overview'); ownerShell('activity', `<h3>Recent activity</h3><div class="tablewrap"><table><tbody>${d.recent.map((a) => `<tr><td>${dt(a.created_at)}</td><td>${esc(a.school || 'Platform')}</td><td>${esc(a.actor || '')}</td><td>${esc(a.action)}</td><td class="meta">${esc(a.details || '')}</td></tr>`).join('')}</tbody></table></div>`); };
})();
