'use strict';
// Classroom: dashboards, the Moodle-style course page, lessons, assignments, quizzes, forum, grades, gradebook, cohorts, certificates.
(() => {
const { S, esc, api, post, patch, put, del, R, badge, date, dt, paras, pct } = Object.assign(SW, { S: SW.S });
const $ = (s, el = document) => el.querySelector(s);
const A = SW.acts, F = SW.forms;
const need = () => SW.needLogin() && (S.access && S.access.role ? true : (SW.go('#/dash'), false));
const isTeach = (v) => v.role === 'teacher';

// ---------- dashboard ----------
R(/^\/dash$/, async () => {
  if (!SW.needLogin()) return;
  if (!S.slug) return SW.afterLogin();
  const role = S.access && S.access.role;
  if (!role) {
    return SW.render(`<div class="wrap narrow"><div class="card"><h2>Join ${esc(S.cfg.school.name)}</h2><p>You are signed in as ${esc(S.me.full_name)} but have not joined this school yet.</p><button class="btn" data-act="join">Join as a student</button></div></div>`);
  }
  if (role === 'instructor_pending') return SW.render('<div class="wrap narrow"><div class="callout warn"><h3>Instructor application pending</h3><p>The school administrator will review your application. You will get an email when it is approved.</p></div></div>');
  const [mine, cal] = await Promise.all([api('/me/courses'), api('/me/calendar').catch(() => ({ events: [] }))]);
  let extra = '';
  if (role === 'student') {
    const [all, certs, ann] = await Promise.all([api('/courses'), api('/me/certificates'), api('/dashboard')]);
    const taken = new Set(mine.courses.map((c) => c.id));
    const avail = all.courses.filter((c) => c.status === 'published' && !taken.has(c.id));
    extra = `${certs.certificates.length ? `<h3>My certificates</h3><div class="grid g3">${certs.certificates.map((c) => `<div class="card"><h4>${esc(c.course_title)}</h4><p class="meta">${esc(c.certificate_number)} ${badge(c.status)}</p><a class="btn sm" href="#/cert/${esc(c.id)}">View certificate</a></div>`).join('')}</div>` : ''}
      ${avail.length ? `<h3>Available courses</h3><div class="grid g3">${avail.map((c) => `<div class="card"><h4>${esc(c.title)}</h4><p>${esc(c.summary || '')}</p><a class="btn sm line" href="#/c/${esc(c.id)}">Details</a> <button class="btn sm" data-act="apply-course" data-id="${esc(c.id)}">Apply</button></div>`).join('')}</div>` : ''}
      ${(ann.announcements || []).length ? `<h3>Announcements</h3>${ann.announcements.map((a) => `<div class="thread"><strong>${esc(a.title)}</strong><div class="meta">${date(a.created_at)}</div>${paras(a.body)}</div>`).join('')}` : ''}`;
  }
  let stats = '';
  if (SW.isManager()) {
    const d = await api('/dashboard');
    const s = d.stats;
    stats = `<div class="grid g4"><div class="card stat"><b>${s.students}</b><span>Students</span></div><div class="card stat"><b>${s.instructors}</b><span>Instructors</span></div><div class="card stat"><b>${s.courses}</b><span>Courses</span></div>
      <a class="card stat ${s.enrollments_pending ? 'alert' : ''}" href="#/admin/enrol"><b>${s.enrollments_pending}</b><span>Applications to review</span></a><a class="card stat ${s.applications_pending ? 'alert' : ''}" href="#/admin/people"><b>${s.applications_pending}</b><span>Instructor applications</span></a><a class="card stat" href="#/admin/enquiries"><b>${s.enquiries_new}</b><span>New enquiries</span></a></div>
      <p class="notice">School link to share: <strong>${esc(d.share_url)}</strong> · <a href="#/admin">Open administration</a></p>`;
  }
  const cards = mine.courses.map((c) => role === 'student'
    ? `<div class="card ${c.status === 'approved' ? 'click' : ''}">${badge(c.status)}<h3>${esc(c.title)}</h3><p class="meta">${esc(c.cohort_name || (c.delivery_mode === 'self-paced' ? 'Self-paced' : 'No cohort yet'))}${c.starts_at ? ' · starts ' + date(c.starts_at) : ''}</p>
        ${c.status === 'approved' ? `<progress max="100" value="${c.progress}"></progress><p class="pnum">${c.progress}% complete</p><a class="btn sm" href="#/c/${esc(c.id)}">Continue</a>` : '<p class="muted">Waiting for approval.</p>'}</div>`
    : `<div class="card"><h3>${esc(c.title)}</h3><p class="meta">${badge(c.status)} · ${c.students} students · ${c.to_grade} to grade</p><a class="btn sm" href="#/c/${esc(c.id)}">Open course</a></div>`).join('');
  SW.render(`<div class="wrap"><div class="pagehead"><div><h2>My learning</h2><p class="muted">Welcome, ${esc(S.me.full_name)}. ${S.me.email_verified ? '' : '<span class="badge pending">Email not verified</span> <button class="linkbtn" data-act="resend-verify">Resend verification email</button>'}</p></div></div>
  ${stats}<h3>${role === 'student' ? 'My courses' : 'Courses'}</h3><div class="grid g3">${cards || '<p class="muted">No courses yet.</p>'}</div>
  ${cal.events.length ? `<h3>Coming up</h3><div class="tablewrap"><table><tbody>${cal.events.slice(0, 8).map((e) => `<tr><td>${date(e.at)}</td><td>${esc(e.kind)}</td><td>${esc(e.title)}</td><td>${esc(e.course)}</td></tr>`).join('')}</tbody></table></div>` : ''}${extra}</div>`);
});
A.join = async () => { await post('/auth/join'); await SW.refreshMe(); SW.route(); };
A['apply-course'] = async (el) => {
  const go = async (note) => { const r = await post('/enrollments', { course_id: el.dataset.id, ...(note ? { note } : {}) }); SW.toast(r.message || 'Application sent.'); SW.route(); };
  try { await go(); } catch (x) {
    if (x.data && x.data.need_note) SW.formModal({ title: 'Prerequisite required', submit: 'Apply', fields: [{ name: 'note', type: 'textarea', label: x.message, required: true, placeholder: 'Describe your equivalent qualification or experience' }], onSubmit: (v) => go(v.note) });
    else throw x;
  }
};

// ---------- course shell ----------
const TABS = (v, id) => {
  const t = [['', 'Course'], ['grades', 'Grades'], ['forum', 'Forum']];
  if (isTeach(v)) t.push(['gradebook', 'Gradebook'], ['cohorts', 'Cohorts & attendance'], ['certs', 'Certificates']);
  if (v.can_manage) t.push(['settings', 'Settings']);
  return t.map(([k, l]) => `<a class="${(SW.sub || '') === k ? 'on' : ''}" href="#/c/${esc(id)}${k ? '/' + k : ''}">${l}</a>`).join('');
};
const shell = (v, sub, inner, side = '') => {
  SW.sub = sub;
  SW.render(`<div class="wrap"><div class="crumbs"><a href="#/dash">My learning</a> / ${esc(v.course.title)}</div>
    <div class="pagehead"><div><h2>${esc(v.course.title)}</h2>${v.course.prerequisite ? `<p class="meta">Prerequisite: ${esc(v.course.prerequisite.title)}</p>` : ''}</div>${v.progress ? `<div class="card stat"><b>${v.progress.percent}%</b><span>complete</span></div>` : ''}</div>
    <div class="tabs">${TABS(v, v.course.id)}</div><div class="course"><aside class="index">${side}</aside><section>${inner}</section></div></div>`);
};
const index = (v, cur) => {
  let h = '<h4>Course index</h4>';
  for (const w of v.weeks) {
    if (!w.title && !w.lessons.length && !w.assignments.length && !w.quizzes.length && !isTeach(v)) continue;
    h += `<a href="#/c/${esc(v.course.id)}#w${w.week}"><span class="tick"></span><strong>Week ${w.week}</strong></a>`;
    for (const l of w.lessons) h += `<a class="${cur === l.id ? 'on' : ''}" href="#/l/${esc(v.course.id)}/${esc(l.id)}"><span class="tick">${l.done ? '✓' : ''}</span>${esc(l.title)}</a>`;
    for (const a of w.assignments) h += `<a class="${cur === a.id ? 'on' : ''}" href="#/a/${esc(v.course.id)}/${esc(a.id)}"><span class="tick">${a.mine ? '✓' : ''}</span>${esc(a.title)}</a>`;
    for (const q of w.quizzes) h += `<a class="${cur === q.id ? 'on' : ''}" href="#/q/${esc(v.course.id)}/${esc(q.id)}"><span class="tick">${q.mine ? '✓' : ''}</span>${esc(q.title)}</a>`;
  }
  return h;
};
const load = async (id) => { const v = await api(`/courses/${encodeURIComponent(id)}/view`); S.view = v; return v; };
const lessonIcon = (l) => ({ video: '▶', file: '⬇', link: '↗' }[l.kind] || '☰');

// course landing (not enrolled)
const preview = (v) => {
  const c = v.course, e = v.enrollment;
  let action = '';
  if (!S.me) action = '<a class="btn" href="#/login">Log in to apply</a>';
  else if (!S.access.role) action = '<button class="btn" data-act="join">Join this school first</button>';
  else if (S.access.role === 'student') action = e ? `<p>${badge(e.status)} Your application is ${esc(e.status)}.</p>` : `<button class="btn" data-act="apply-course" data-id="${esc(c.id)}">Apply for this course</button>`;
  SW.render(`<div class="wrap"><div class="crumbs"><a href="#/courses">Courses</a> / ${esc(c.title)}</div><h2>${esc(c.title)}</h2><div class="grid g2"><div class="card"><p>${esc(c.summary || '')}</p>${paras(c.description)}${c.outcomes ? `<h3>What you will learn</h3><div class="prose pre">${esc(c.outcomes)}</div>` : ''}${c.requirements ? `<h3>Requirements</h3><div class="prose pre">${esc(c.requirements)}</div>` : ''}</div>
  <div class="card"><h3>At a glance</h3><p>Duration: ${c.duration_weeks || '–'} weeks<br>Pass mark: ${c.pass_mark}%${c.prerequisite ? `<br>Prerequisite: ${esc(c.prerequisite.title)}` : ''}</p>${c.delivery_info ? `<div class="prose pre">${esc(c.delivery_info)}</div>` : ''}${action}</div></div></div>`);
};

R(/^\/c\/([^/]+)$/, async (id) => {
  const v = await load(id); if (!v.role) return preview(v);
  const t = isTeach(v), c = v.course;
  const weeks = v.weeks.filter((w) => t || w.title || w.lessons.length || w.assignments.length || w.quizzes.length).map((w) => {
    const items = [
      ...w.lessons.map((l) => `<div class="act"><span class="ico l">${lessonIcon(l)}</span><div class="t"><a href="#/l/${esc(c.id)}/${esc(l.id)}">${esc(l.title)}</a> ${l.published ? '' : badge('draft')}<div class="meta">${esc(l.kind)}${l.done ? ' · done' : ''}</div></div>${t ? `<button class="btn sm line" data-act="edit-lesson" data-id="${esc(l.id)}">Edit</button>` : l.done ? '<span class="badge done">done</span>' : ''}</div>`),
      ...w.assignments.map((a) => `<div class="act"><span class="ico a">✎</span><div class="t"><a href="#/a/${esc(c.id)}/${esc(a.id)}">${esc(a.title)}</a> ${a.published ? '' : badge('draft')}<div class="meta">Assignment${a.due_at ? ' · due ' + date(a.due_at) : ''} · weight ${a.weight}%${t ? ` · ${a.submissions} submitted, ${a.to_grade} to grade` : ''}${a.mine ? ' · ' + (a.mine.status === 'graded' ? 'graded ' + a.mine.score + '/' + a.max_score : esc(a.mine.status)) : ''}</div></div>${t ? `<button class="btn sm line" data-act="edit-assign" data-id="${esc(a.id)}">Edit</button>` : ''}</div>`),
      ...w.quizzes.map((q) => `<div class="act"><span class="ico q">?</span><div class="t"><a href="#/q/${esc(c.id)}/${esc(q.id)}">${esc(q.title)}</a> ${q.published ? '' : badge('draft')}<div class="meta">Quiz · ${q.questions} questions${q.time_limit_min ? ' · ' + q.time_limit_min + ' min' : ''} · weight ${q.weight}%${q.mine ? ' · best ' + q.mine.score + '/' + q.mine.max_score : ''}</div></div>${t ? `<button class="btn sm line" data-act="edit-quiz" data-id="${esc(q.id)}">Edit</button>` : ''}</div>`),
    ].join('');
    return `<details class="weekbox" id="w${w.week}" ${w.week <= 1 || location.hash.includes('#w' + w.week) ? 'open' : ''}><summary><span>Week ${w.week}${w.title ? ': ' + esc(w.title) : ''}</span><span class="meta">${w.threads ? w.threads + ' discussions' : ''}</span></summary><div class="wbody">
      ${w.overview ? `<div class="prose pre">${esc(w.overview)}</div>` : ''}${items || '<p class="muted">Nothing here yet.</p>'}${w.conclusion ? `<div class="callout"><strong>Week conclusion</strong><br>${esc(w.conclusion)}</div>` : ''}
      <div class="btnrow"><a class="btn sm line" href="#/c/${esc(c.id)}/forum/week/${w.week}">Week ${w.week} forum</a>${t ? `<button class="btn sm line" data-act="edit-week" data-week="${w.week}">Edit week</button><button class="btn sm line" data-act="add-lesson" data-week="${w.week}">+ Lesson</button><button class="btn sm line" data-act="add-assign" data-week="${w.week}">+ Assignment</button><button class="btn sm line" data-act="add-quiz" data-week="${w.week}">+ Quiz</button>` : ''}</div></div></details>`;
  }).join('');
  const cohort = v.cohort ? `<div class="card"><h3>My cohort</h3><p><strong>${esc(v.cohort.name)}</strong> (${esc(v.cohort.delivery_mode)})<br>${v.cohort.starts_at ? 'Starts ' + date(v.cohort.starts_at) : ''}${v.cohort.venue ? '<br>Venue: ' + esc(v.cohort.venue) : ''}${v.cohort.timetable ? '<br>' + esc(v.cohort.timetable) : ''}${v.attendance ? `<br>Attendance: ${v.attendance.present}/${v.attendance.sessions} sessions` : ''}</p></div>` : '';
  const cert = v.certificate ? `<div class="callout"><strong>Certificate ${esc(v.certificate.status)}</strong> · ${esc(v.certificate.certificate_number)} <a href="#/cert/${esc(v.certificate.id)}">View</a></div>` : '';
  shell(v, '', `${cert}<div class="card">${c.summary ? `<p>${esc(c.summary)}</p>` : ''}${paras(c.description)}${c.outcomes ? `<details><summary>Learning outcomes</summary><div class="prose pre">${esc(c.outcomes)}</div></details>` : ''}${c.requirements ? `<details><summary>Requirements</summary><div class="prose pre">${esc(c.requirements)}</div></details>` : ''}${c.delivery_info ? `<details><summary>How this course runs</summary><div class="prose pre">${esc(c.delivery_info)}</div></details>` : ''}</div>${cohort}<h3>Weeks</h3>${weeks}`, index(v));
  const hm = /#w(\d+)/.exec(location.hash); if (hm) { const e = document.getElementById('w' + hm[1]); if (e) e.open = true; }
});

// ---------- lesson ----------
R(/^\/l\/([^/]+)\/([^/]+)$/, async (cid, lid) => {
  const v = await load(cid); if (!v.role) return SW.go('#/c/' + cid);
  const l = v.weeks.flatMap((w) => w.lessons).find((x) => x.id === lid); if (!l) throw new Error('Lesson not found.');
  const t = isTeach(v);
  shell(v, '', `<div class="card"><p class="meta">Week ${l.week} · ${esc(l.kind)}</p><h3>${esc(l.title)}</h3><div class="prose pre">${esc(l.body || '')}</div>
    ${l.resource_url ? `<p><a class="btn sm line" href="${SW.safeHref(l.resource_url)}" target="_blank" rel="noopener">Open resource ↗</a></p>` : ''}${l.file_id ? `<p><a class="btn sm line" data-act="dl" data-id="${esc(l.file_id)}" href="#">Download file</a></p>` : ''}
    <div class="btnrow">${t ? `<button class="btn sm line" data-act="edit-lesson" data-id="${esc(l.id)}">Edit</button>` : `<button class="btn" data-act="done" data-id="${esc(l.id)}" data-done="${l.done ? 0 : 1}">${l.done ? 'Mark as not done' : 'Mark as done'}</button>`}<a class="btn sm line" href="#/c/${esc(cid)}#w${l.week}">Back to week ${l.week}</a></div></div>`, index(v, lid));
});
A.done = async (el) => { await post(`/lessons/${el.dataset.id}/complete`, { done: el.dataset.done === '1' }); SW.route(); };
A.dl = async (el) => {
  const r = await fetch('/api/files/' + el.dataset.id, { credentials: 'same-origin' });
  if (!r.ok) throw new Error('Could not download that file.');
  const b = await r.blob(), a = document.createElement('a'); a.href = URL.createObjectURL(b);
  a.download = (/filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '') || [])[1] || 'download'; document.body.appendChild(a); a.click(); a.remove();
};

// ---------- assignment ----------
R(/^\/a\/([^/]+)\/([^/]+)$/, async (cid, aid) => {
  const v = await load(cid); if (!v.role) return SW.go('#/c/' + cid);
  const a = v.weeks.flatMap((w) => w.assignments).find((x) => x.id === aid); if (!a) throw new Error('Assignment not found.');
  const t = isTeach(v), m = a.mine;
  const rub = a.rubric.length ? `<h4>Rubric</h4><div class="tablewrap"><table><thead><tr><th>Criterion</th><th class="num">Points</th>${m && m.rubric_scores.length ? '<th class="num">Your score</th>' : ''}</tr></thead><tbody>${a.rubric.map((r, i) => `<tr><td><strong>${esc(r.criterion)}</strong><div class="meta">${esc(r.description || '')}</div></td><td class="num">${r.points}</td>${m && m.rubric_scores.length ? `<td class="num">${m.rubric_scores[i] ?? ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '';
  let body = '';
  if (t) {
    const d = await api(`/assignments/${aid}/submissions`);
    body = `<h3>Submissions (${d.submissions.length})</h3>${d.submissions.length ? `<div class="tablewrap"><table><thead><tr><th>Student</th><th>Status</th><th class="num">Score</th><th></th></tr></thead><tbody>${d.submissions.map((s) => `<tr><td>${esc(s.full_name)}<div class="meta">${esc(s.email)}</div></td><td>${badge(s.status)}</td><td class="num">${s.score ?? '–'}/${a.max_score}</td><td><button class="btn sm" data-act="grade" data-aid="${esc(aid)}" data-id="${esc(s.id)}">${s.status === 'submitted' ? 'Grade' : 'Review'}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No submissions yet.</p>'}
      ${d.missing.length ? `<p class="meta">Not yet submitted: ${d.missing.map((x) => esc(x.full_name)).join(', ')}</p>` : ''}`;
    S.subs = d.submissions;
  } else if (m && m.status !== 'returned') {
    body = `<div class="callout"><strong>Your submission</strong> ${badge(m.status)}${m.score != null ? ` · <strong>${m.score}/${a.max_score}</strong>` : ''}<br>Submitted ${dt(m.submitted_at)}${m.response_text ? `<div class="prose pre">${esc(m.response_text)}</div>` : ''}${m.attachment_url ? `<br><a href="${SW.safeHref(m.attachment_url)}" target="_blank" rel="noopener">Your link ↗</a>` : ''}${m.file_id ? '<br><a href="#" data-act="dl" data-id="' + esc(m.file_id) + '">Your uploaded file</a>' : ''}</div>${m.feedback ? `<div class="callout"><strong>Feedback</strong><br>${esc(m.feedback)}</div>` : ''}`;
  } else {
    body = `${m ? `<div class="callout warn"><strong>Returned for resubmission</strong><br>${esc(m.feedback || '')}</div>` : ''}<form class="card" data-form="submit" data-id="${esc(aid)}"><h4>Submit your work</h4><label>Your answer or notes<textarea name="response_text" maxlength="8000"></textarea></label><label>Link to your work (optional)<input name="attachment_url" type="url" placeholder="https://"></label><label>Or upload a file (PDF, Word, image, zip, source code; max 1.3 MB)<input name="file" type="file"></label><button class="btn" type="submit">Submit</button><p class="formmsg"></p></form>`;
  }
  shell(v, '', `<div class="card"><p class="meta">Week ${a.week} · ${a.max_score} marks · weight ${a.weight}%${a.due_at ? ' · due ' + dt(a.due_at) : ''}</p><h3>${esc(a.title)}</h3><div class="prose pre">${esc(a.instructions || '')}</div>${a.resource_url ? `<p><a href="${SW.safeHref(a.resource_url)}" target="_blank" rel="noopener">Resource ↗</a></p>` : ''}${rub}${t ? `<div class="btnrow"><button class="btn sm line" data-act="edit-assign" data-id="${esc(aid)}">Edit</button></div>` : ''}</div>${body}`, index(v, aid));
});
F.submit = async (f, m) => {
  const v = SW.formObj(f), file = f.elements.file.files[0];
  let file_id; if (file) file_id = (await SW.upload(file, 'submission')).id;
  if (!v.response_text.trim() && !v.attachment_url && !file_id) throw new Error('Add an answer, a link or a file.');
  await post('/submissions', { assignment_id: f.dataset.id, response_text: v.response_text, attachment_url: v.attachment_url, file_id });
  SW.toast('Submitted.'); SW.route();
};
A.grade = async (el) => {
  const s = S.subs.find((x) => x.id === el.dataset.id), a = S.view.weeks.flatMap((w) => w.assignments).find((x) => x.id === el.dataset.aid);
  const rub = a.rubric;
  const extra = `<div class="card">${s.response_text ? `<div class="prose pre">${esc(s.response_text)}</div>` : '<p class="muted">No text answer.</p>'}${s.attachment_url ? `<p><a href="${SW.safeHref(s.attachment_url)}" target="_blank" rel="noopener">Student link ↗</a></p>` : ''}${s.file_id ? `<p><a href="#" data-act="dl" data-id="${esc(s.file_id)}">${esc(s.file_name || 'Download file')}</a></p>` : ''}</div>`;
  const fields = rub.length ? rub.map((r, i) => ({ name: 'r' + i, type: 'number', label: `${r.criterion} (max ${r.points})`, value: s.rubric_scores[i] ?? '', min: 0, step: '0.5', help: r.description })) : [{ name: 'score', type: 'number', label: `Score (max ${a.max_score})`, value: s.score ?? '', min: 0, step: '0.5' }];
  fields.push({ name: 'feedback', type: 'textarea', label: 'Feedback to the student', value: s.feedback || '' }, { name: 'ret', type: 'checkbox', label: 'Return for resubmission instead of grading' });
  SW.formModal({ title: 'Grade: ' + s.full_name, wide: true, fields, extra, submit: 'Save', onSubmit: async (v) => {
    const body = { feedback: v.feedback };
    if (v.ret) body.decision = 'return';
    else if (rub.length) body.rubric_scores = rub.map((r, i) => Number(v['r' + i]) || 0); else body.score = Number(v.score);
    await patch('/submissions/' + s.id, body); SW.toast('Saved.'); SW.route();
  } });
};

// ---------- quiz ----------
R(/^\/q\/([^/]+)\/([^/]+)$/, async (cid, qid) => {
  const v = await load(cid); if (!v.role) return SW.go('#/c/' + cid);
  const t = isTeach(v), d = await api('/quizzes/' + qid), q = d.quiz;
  let body;
  if (t) {
    body = `<h4>Questions (${d.questions.length})</h4>${d.questions.map((x, i) => `<div class="q"><strong>${i + 1}. ${esc(x.text)}</strong>${x.options.map((o, j) => `<div class="opt">${j === x.correct ? '✓' : '○'} ${esc(o)}</div>`).join('')}</div>`).join('')}
      <h4>Attempts</h4>${d.attempts.length ? `<div class="tablewrap"><table><tbody>${d.attempts.map((a) => `<tr><td>${esc(a.full_name)}</td><td>best ${a.best}/${a.max_score}</td><td>${a.attempts} attempt(s)</td><td><button class="btn sm line" data-act="reset-attempt" data-qid="${esc(qid)}" data-sid="${esc(a.student_id)}">Reset</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No attempts yet.</p>'}
      <div class="btnrow"><button class="btn sm line" data-act="edit-quiz" data-id="${esc(qid)}">Edit quiz</button></div>`;
  } else {
    S.quiz = d;
    const past = d.my_attempts.length ? `<p>Your attempts: ${d.my_attempts.map((a) => `${a.score}/${a.max_score}`).join(', ')}</p>` : '';
    body = `${past}${d.attempts_left > 0 ? `<form data-form="attempt" data-id="${esc(qid)}">${q.time_limit_min ? `<p class="callout warn">Suggested time: ${q.time_limit_min} minutes. Your instructor may check timing.</p>` : ''}${d.questions.map((x, i) => `<fieldset class="q"><legend><strong>${i + 1}. ${esc(x.text)}</strong></legend>${x.options.map((o, j) => `<label class="opt"><input type="radio" name="${esc(x.id)}" value="${j}">${esc(o)}</label>`).join('')}</fieldset>`).join('')}<button class="btn" type="submit">Submit answers</button><p class="formmsg"></p></form>` : '<p class="callout">You have used all your attempts. Ask your instructor if you need another.</p>'}<div id="qres"></div>`;
  }
  shell(v, '', `<div class="card"><p class="meta">Week ${q.week} · weight ${q.weight}% · ${q.max_attempts} attempt(s) allowed</p><h3>${esc(q.title)}</h3><p>${esc(q.instructions || '')}</p>${body}</div>`, index(v, qid));
});
F.attempt = async (f) => {
  const answers = {}; for (const [k, val] of new FormData(f).entries()) answers[k] = val;
  const r = await post(`/quizzes/${f.dataset.id}/attempt`, { answers });
  const qs = S.quiz.questions;
  f.outerHTML = `<div class="callout"><h3>Score: ${r.score}/${r.max_score} (${r.percent}%)</h3><p>${r.attempts_left ? r.attempts_left + ' attempt(s) left.' : 'No attempts left.'}</p></div>${r.review.map((x, i) => `<div class="q ${x.right ? 'right' : 'wrong'}"><strong>${i + 1}. ${esc(qs[i].text)}</strong><div>Your answer: ${x.picked == null ? '<em>none</em>' : esc(qs[i].options[x.picked])}</div>${x.right ? '' : `<div>Correct answer: ${esc(qs[i].options[x.correct])}</div>`}</div>`).join('')}<a class="btn" href="#/c/${esc(S.view.course.id)}">Back to course</a>`;
};
A['reset-attempt'] = (el) => SW.confirm({ title: 'Reset attempts', text: 'Delete this student\'s attempts so they can try again?', yes: 'Reset', onYes: async () => { await del(`/quizzes/${el.dataset.qid}/attempts/${el.dataset.sid}`); SW.route(); } });

// ---------- grades (student) ----------
R(/^\/c\/([^/]+)\/grades$/, async (id) => {
  const v = await load(id); if (!v.role) return SW.go('#/c/' + id);
  if (isTeach(v)) return SW.go(`#/c/${id}/gradebook`);
  const g = v.grades;
  shell(v, 'grades', `<div class="card"><h3>My grades</h3><div class="tablewrap"><table><thead><tr><th>Item</th><th>Week</th><th class="num">Weight</th><th class="num">Result</th></tr></thead><tbody>${g.items.map((i) => `<tr><td>${esc(i.title)} <span class="meta">${esc(i.type)}</span></td><td>${i.week}</td><td class="num">${i.weight}%</td><td class="num ${i.state === 'graded' ? 'cell-ok' : 'cell-wait'}">${i.pct != null ? pct(i.pct) : esc(i.state || 'not yet')}</td></tr>`).join('')}</tbody><tfoot><tr><th colspan="3">Course total (pass mark ${v.course.pass_mark}%)</th><th class="num">${pct(g.final)}</th></tr></tfoot></table></div>
    <p>${g.passed ? badge('passed') + ' You have met the completion standard.' : g.complete ? 'All work is marked. Your total is below the pass mark.' : 'Some work is still to be submitted or marked.'}</p></div>`, index(v));
});

// ---------- forum ----------
R(/^\/c\/([^/]+)\/forum(?:\/week\/(\d+))?$/, async (id, week) => {
  const v = await load(id); if (!v.role) return SW.go('#/c/' + id);
  const d = await api(`/courses/${id}/forum${week !== undefined ? '?week=' + week : ''}`);
  shell(v, 'forum', `<div class="pagehead"><h3>${week !== undefined ? 'Week ' + week + ' discussions' : 'Course forum'}</h3><button class="btn sm" data-act="new-thread" data-week="${week ?? 0}">New discussion</button></div>
    ${week !== undefined ? `<p><a href="#/c/${esc(id)}/forum">All discussions</a></p>` : ''}${d.threads.map((t) => `<div class="thread"><a href="#/c/${esc(id)}/forum/${esc(t.id)}"><strong>${esc(t.title)}</strong></a><div class="meta">${esc(t.full_name)} · ${dt(t.created_at)} · ${t.week ? 'Week ' + t.week : 'General'} · ${t.replies} replies</div></div>`).join('') || '<p class="muted">No discussions yet. Start one.</p>'}`, index(v));
});
R(/^\/c\/([^/]+)\/forum\/(?!week)([^/]+)$/, async (id, tid) => {
  const v = await load(id); if (!v.role) return SW.go('#/c/' + id);
  const d = await api(`/courses/${id}/forum?thread=${encodeURIComponent(tid)}`), t = d.thread, mod = isTeach(v);
  shell(v, 'forum', `<p><a href="#/c/${esc(id)}/forum">← All discussions</a></p><div class="thread"><h3>${esc(t.title)}</h3><div class="meta">${esc(t.full_name)} · ${dt(t.created_at)}</div>${paras(t.body)}${mod || t.user_id === d.me ? `<button class="linkbtn" data-act="del-post" data-id="${esc(t.id)}">Delete</button>` : ''}</div>
    ${d.replies.map((r) => `<div class="thread reply"><div class="meta">${esc(r.full_name)} · ${dt(r.created_at)}</div>${paras(r.body)}${mod || r.user_id === d.me ? `<button class="linkbtn" data-act="del-post" data-id="${esc(r.id)}">Delete</button>` : ''}</div>`).join('')}
    <form class="card" data-form="reply" data-cid="${esc(id)}" data-id="${esc(t.id)}"><label>Reply<textarea name="body" required maxlength="4000"></textarea></label><button class="btn" type="submit">Post reply</button><p class="formmsg"></p></form>`, index(v));
});
A['new-thread'] = (el) => SW.formModal({ title: 'New discussion', fields: [{ name: 'title', label: 'Title', required: true }, { name: 'body', type: 'textarea', label: 'Message', required: true }], submit: 'Post', onSubmit: async (v) => { await post('/forum', { course_id: S.view.course.id, week: Number(el.dataset.week), ...v }); SW.route(); } });
F.reply = async (f) => { await post('/forum', { course_id: f.dataset.cid, parent_id: f.dataset.id, body: SW.formObj(f).body }); SW.route(); };
A['del-post'] = (el) => SW.confirm({ title: 'Delete post', text: 'Delete this post?', danger: true, yes: 'Delete', onYes: async () => { await del('/forum/' + el.dataset.id); SW.route(); } });

// ---------- gradebook ----------
R(/^\/c\/([^/]+)\/gradebook$/, async (id) => {
  const v = await load(id); if (!isTeach(v)) return SW.go('#/c/' + id);
  const g = await api(`/courses/${id}/gradebook`); S.gb = g;
  shell(v, 'gradebook', `<div class="pagehead"><h3>Gradebook</h3><button class="btn sm line" data-act="gb-csv">Download CSV</button></div><div class="tablewrap"><table><thead><tr><th>Student</th>${g.columns.map((c) => `<th class="num" title="${esc(c.title)}">${esc(c.title.length > 18 ? c.title.slice(0, 16) + '…' : c.title)}<br>${c.weight}%</th>`).join('')}<th class="num">Final</th><th>Status</th></tr></thead><tbody>${g.rows.map((r) => `<tr><td>${esc(r.full_name)}</td>${r.cells.map((c) => `<td class="num ${c.pct != null ? 'cell-ok' : c.state === 'submitted' ? 'cell-wait' : 'cell-none'}">${c.pct != null ? pct(c.pct) : c.state === 'submitted' ? 'to grade' : '–'}</td>`).join('')}<td class="num"><strong>${pct(r.final)}</strong></td><td>${r.passed ? badge('passed') : r.complete ? badge('failed') : badge('pending')}${r.certificate ? ' ' + badge('issued') : ''}</td></tr>`).join('') || '<tr><td>No students yet.</td></tr>'}</tbody></table></div>`, index(v));
});
A['gb-csv'] = () => { const g = S.gb; SW.csv([['Student', 'Email', ...g.columns.map((c) => c.title + ' (' + c.weight + '%)'), 'Final %', 'Passed'], ...g.rows.map((r) => [r.full_name, r.email, ...r.cells.map((c) => c.pct ?? ''), r.final ?? '', r.passed ? 'yes' : 'no'])], 'gradebook-' + g.course.title.replace(/\W+/g, '-') + '.csv'); };

// ---------- cohorts and attendance ----------
R(/^\/c\/([^/]+)\/cohorts$/, async (id) => {
  const v = await load(id); if (!isTeach(v)) return SW.go('#/c/' + id);
  const d = await api(`/courses/${id}/cohorts`); S.cohorts = d.cohorts;
  shell(v, 'cohorts', `<div class="pagehead"><h3>Cohorts</h3>${v.can_manage ? '<button class="btn sm" data-act="new-cohort">New cohort</button>' : ''}</div>${d.cohorts.map((c) => `<div class="card"><h4>${esc(c.name)} ${badge(c.status)}</h4><p class="meta">${esc(c.delivery_mode)} · ${c.students}${c.capacity ? '/' + c.capacity : ''} students · ${c.starts_at ? date(c.starts_at) : 'no start date'}${c.ends_at ? ' to ' + date(c.ends_at) : ''}${c.venue ? ' · ' + esc(c.venue) : ''}${c.instructors ? ' · ' + esc(c.instructors) : ''}</p>${c.timetable ? `<p>${esc(c.timetable)}</p>` : ''}<div class="btnrow"><a class="btn sm" href="#/att/${esc(id)}/${esc(c.id)}">Attendance</a>${v.can_manage ? `<button class="btn sm line" data-act="edit-cohort" data-id="${esc(c.id)}">Edit</button><button class="btn sm line" data-act="cohort-inst" data-id="${esc(c.id)}">Assign instructor</button>` : ''}</div></div>`).join('') || '<p class="muted">No cohorts yet.</p>'}`, index(v));
});
const cohortFields = (c = {}) => [{ name: 'name', label: 'Cohort name', value: c.name, required: true, placeholder: 'Beginner Cohort 001' }, { name: 'delivery_mode', type: 'select', label: 'Delivery', value: c.delivery_mode || 'instructor-led', options: ['instructor-led', 'self-paced'] }, { name: 'capacity', type: 'number', label: 'Capacity (blank for no limit)', value: c.capacity ?? '' }, { name: 'starts_at', type: 'date', label: 'Starts', value: c.starts_at || '' }, { name: 'ends_at', type: 'date', label: 'Ends', value: c.ends_at || '' }, { name: 'venue', label: 'Venue or meeting link', value: c.venue || '' }, { name: 'timetable', label: 'Timetable', value: c.timetable || '', placeholder: 'Tue and Thu, 5pm to 7pm' }];
A['new-cohort'] = () => SW.formModal({ title: 'New cohort', fields: cohortFields(), onSubmit: async (v) => { await post(`/courses/${S.view.course.id}/cohorts`, v); SW.route(); } });
A['edit-cohort'] = (el) => { const c = S.cohorts.find((x) => x.id === el.dataset.id); SW.formModal({ title: 'Edit cohort', fields: [...cohortFields(c), { name: 'status', type: 'select', label: 'Status', value: c.status, options: ['active', 'completed', 'archived'] }], onSubmit: async (v) => { await patch('/cohorts/' + c.id, v); SW.route(); } }); };
A['cohort-inst'] = async (el) => { const d = await api('/dashboard'); SW.formModal({ title: 'Assign instructor to cohort', fields: [{ name: 'instructor_id', type: 'select', label: 'Instructor', options: d.instructors.map((i) => [i.id, i.full_name]) }], onSubmit: async (v) => { await post(`/cohorts/${el.dataset.id}/instructor`, v); SW.toast('Assigned.'); SW.route(); } }); };
R(/^\/att\/([^/]+)\/([^/]+)$/, async (cid, hid) => {
  const v = await load(cid); if (!isTeach(v)) return SW.go('#/c/' + cid);
  const date0 = new Date().toISOString().slice(0, 10), d = await api(`/cohorts/${hid}/attendance?date=${date0}`);
  S.att = { cid, hid };
  shell(v, 'cohorts', `<p><a href="#/c/${esc(cid)}/cohorts">← Cohorts</a></p><div class="card"><h3>Attendance: ${esc(d.cohort.name)}</h3><form data-form="att"><label>Session date<input type="date" name="date" value="${date0}" id="attdate"></label><div class="tablewrap"><table><thead><tr><th>Student</th><th>Today</th><th class="num">Attended</th></tr></thead><tbody>${d.students.map((s) => `<tr><td>${esc(s.full_name)}</td><td><select name="s_${esc(s.id)}">${['present', 'late', 'absent', 'excused'].map((o) => `<option ${s.status === o || (!s.status && o === 'present') ? 'selected' : ''}>${o}</option>`).join('')}</select></td><td class="num">${s.present || 0}/${s.sessions || 0}</td></tr>`).join('')}</tbody></table></div><div class="btnrow"><button class="btn" type="submit">Save attendance</button><button class="btn line" type="button" data-act="att-csv">Download CSV</button></div><p class="formmsg"></p></form></div>`, index(v));
  S.attData = d;
});
F.att = async (f, m) => {
  const v = SW.formObj(f), marks = Object.keys(v).filter((k) => k.startsWith('s_')).map((k) => ({ student_id: k.slice(2), status: v[k] }));
  await post(`/cohorts/${S.att.hid}/attendance`, { date: v.date, marks }); SW.msg(m, 'Saved.', 'ok');
};
A['att-csv'] = () => SW.csv([['Student', 'Sessions', 'Attended'], ...S.attData.students.map((s) => [s.full_name, s.sessions || 0, s.present || 0])], 'attendance.csv');

// ---------- certificates (staff) ----------
R(/^\/c\/([^/]+)\/certs$/, async (id) => {
  const v = await load(id); if (!isTeach(v)) return SW.go('#/c/' + id);
  const d = await api(`/courses/${id}/eligibility`); S.elig = d;
  shell(v, 'certs', `<h3>Certificates</h3><p class="muted">${v.can_manage ? 'Approve, revoke or reissue certificates.' : 'Only the school administrator issues certificates.'} Pass mark: ${d.course.pass_mark}%.</p><div class="tablewrap"><table><thead><tr><th>Student</th><th class="num">Final</th><th>Standing</th><th>Certificate</th><th></th></tr></thead><tbody>${d.students.map((s) => `<tr><td>${esc(s.full_name)}</td><td class="num">${pct(s.final)}</td><td>${s.passed ? badge('passed') : s.complete ? badge('failed') : badge('pending')}</td><td>${s.certificate ? esc(s.certificate.certificate_number) + ' ' + badge(s.certificate.status) : '–'}</td><td>${v.can_manage ? (s.certificate && s.certificate.status === 'issued' ? `<button class="btn sm line" data-act="revoke" data-id="${esc(s.certificate.id)}">Revoke</button> <button class="btn sm line" data-act="issue" data-sid="${esc(s.id)}" data-re="1">Reissue</button>` : `<button class="btn sm" data-act="issue" data-sid="${esc(s.id)}" data-passed="${s.passed ? 1 : 0}">Issue</button>`) : ''}</td></tr>`).join('') || '<tr><td>No students.</td></tr>'}</tbody></table></div>`, index(v));
});
A.issue = async (el) => {
  const body = { course_id: S.view.course.id, student_id: el.dataset.sid };
  if (el.dataset.re) body.reissue = true;
  try { await post('/certificates', body); SW.toast('Certificate issued.'); SW.route(); } catch (x) {
    if (x.status === 409 && /standard/.test(x.message)) SW.confirm({ title: 'Not yet eligible', text: x.message, yes: 'Approve anyway', onYes: async () => { await post('/certificates', { ...body, force: true }); SW.route(); } });
    else throw x;
  }
};
A.revoke = (el) => SW.confirm({ title: 'Revoke certificate', text: 'The certificate will show as revoked on the verification page.', danger: true, yes: 'Revoke', onYes: async () => { await patch('/certificates/' + el.dataset.id, { status: 'revoked' }); SW.route(); } });

// ---------- course settings (administrator) ----------
R(/^\/c\/([^/]+)\/settings$/, async (id) => {
  const v = await load(id); if (!v.can_manage) return SW.go('#/c/' + id);
  const c = v.course, all = (await api('/courses')).courses.filter((x) => x.id !== id);
  shell(v, 'settings', `<form class="card" data-form="course-settings" data-id="${esc(id)}"><h3>Course settings</h3><label>Title<input name="title" value="${esc(c.title)}" required></label><label>Summary<input name="summary" value="${esc(c.summary || '')}"></label><label>Description<textarea name="description">${esc(c.description || '')}</textarea></label>
  <label>Learning outcomes<textarea name="outcomes">${esc(c.outcomes || '')}</textarea></label><label>Requirements<textarea name="requirements">${esc(c.requirements || '')}</textarea></label><label>How the course runs (delivery, schedule)<textarea name="delivery_info">${esc(c.delivery_info || '')}</textarea></label>
  <div class="row2"><label>Duration (weeks)<input name="duration_weeks" type="number" min="1" max="60" value="${c.duration_weeks || ''}"></label><label>Pass mark (%)<input name="pass_mark" type="number" min="0" max="100" value="${c.pass_mark}"></label>
  <label>Status<select name="status">${['draft', 'published', 'archived'].map((o) => `<option ${c.status === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>
  <label>Prerequisite<select name="prerequisite_course_id"><option value="">None</option>${all.map((x) => `<option value="${esc(x.id)}" ${c.prerequisite && c.prerequisite.id === x.id ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label></div>
  <button class="btn" type="submit">Save</button><p class="formmsg"></p></form>`, index(v));
});
F['course-settings'] = async (f, m) => { await patch(`/courses/${f.dataset.id}/details`, SW.formObj(f)); SW.msg(m, 'Saved.', 'ok'); };

// ---------- editors (instructors and administrators) ----------
const rubricText = (r) => (r || []).map((x) => `${x.criterion} | ${x.points} | ${x.description || ''}`).join('\n');
const parseRubric = (t) => String(t || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const [c, p, ...d] = l.split('|'); return { criterion: (c || '').trim(), points: Number((p || '0').trim()) || 0, description: d.join('|').trim() }; }).filter((r) => r.criterion);
const quizText = (qs) => qs.map((q) => `Q: ${q.text}\n${q.options.map((o, i) => `A: ${i === q.correct ? '*' : ''}${o}`).join('\n')}`).join('\n\n');
const parseQuiz = (t) => { const out = []; let cur = null; for (const raw of String(t || '').split('\n')) { const l = raw.trim(); if (/^Q:/i.test(l)) { cur = { text: l.slice(2).trim(), options: [], correct: 0 }; out.push(cur); } else if (/^A:/i.test(l) && cur) { let o = l.slice(2).trim(); if (o.startsWith('*')) { cur.correct = cur.options.length; o = o.slice(1).trim(); } cur.options.push(o); } } return out; };
const cid = () => S.view.course.id;
const find = (kind, id) => S.view.weeks.flatMap((w) => w[kind]).find((x) => x.id === id);
A['edit-week'] = (el) => { const w = S.view.weeks[Number(el.dataset.week) - 1]; SW.formModal({ title: 'Week ' + w.week, fields: [{ name: 'title', label: 'Week title', value: w.title }, { name: 'overview', type: 'textarea', label: 'Overview (shown at the top of the week)', value: w.overview, rows: 6 }, { name: 'conclusion', type: 'textarea', label: 'Conclusion (shown at the end)', value: w.conclusion }], onSubmit: async (v) => { await put(`/courses/${cid()}/weeks/${w.week}`, v); SW.route(); } }); };
const lessonFields = (l = {}, week) => [{ name: 'title', label: 'Title', value: l.title, required: true }, { name: 'week', type: 'number', label: 'Week', value: l.week || week || 1, min: 1 }, { name: 'kind', type: 'select', label: 'Type', value: l.kind || 'reading', options: ['reading', 'video', 'file', 'link', 'page'] }, { name: 'body', type: 'textarea', label: 'Content', value: l.body, rows: 8 }, { name: 'resource_url', label: 'Link (optional)', value: l.resource_url || '' }, { name: 'file', type: 'file', label: 'Attach a file (optional, max 1.3 MB)' }, { name: 'published', type: 'checkbox', label: 'Published (visible to students)', value: l.published !== 0 }];
const saveLesson = (id) => async (v) => { const body = { course_id: cid(), title: v.title, week: Number(v.week), kind: v.kind, body: v.body, resource_url: v.resource_url, published: v.published }; if (v.file) body.file_id = (await SW.upload(v.file, 'material')).id; if (id) await patch('/lessons/' + id, body); else await post('/lessons', body); SW.route(); };
A['add-lesson'] = (el) => SW.formModal({ title: 'New lesson', fields: lessonFields({}, Number(el.dataset.week)), onSubmit: saveLesson() });
A['edit-lesson'] = (el) => { const l = find('lessons', el.dataset.id); SW.formModal({ title: 'Edit lesson', fields: lessonFields(l), onSubmit: saveLesson(l.id), extra: `<p><button class="linkbtn" type="button" data-act="del-lesson" data-id="${esc(l.id)}">Delete this lesson</button></p>` }); };
A['del-lesson'] = (el) => SW.confirm({ title: 'Delete lesson', text: 'Delete this lesson permanently?', danger: true, yes: 'Delete', onYes: async () => { await del('/lessons/' + el.dataset.id); SW.go('#/c/' + cid()); SW.route(); } });
const assignFields = (a = {}, week) => [{ name: 'title', label: 'Title', value: a.title, required: true }, { name: 'week', type: 'number', label: 'Week', value: a.week || week || 1, min: 1 }, { name: 'instructions', type: 'textarea', label: 'Instructions', value: a.instructions, rows: 6 }, { name: 'due_at', type: 'date', label: 'Due date', value: (a.due_at || '').slice(0, 10) }, { name: 'weight', type: 'number', label: 'Weight in the final grade (%)', value: a.weight ?? 0, min: 0, step: '0.5' }, { name: 'rubric', type: 'textarea', label: 'Rubric: one line per criterion', value: rubricText(a.rubric), rows: 5, help: 'Format: Criterion | points | description. The maximum mark is the sum of the points.' }, { name: 'max_score', type: 'number', label: 'Maximum mark (when there is no rubric)', value: a.max_score || 100 }, { name: 'resource_url', label: 'Resource link (optional)', value: a.resource_url || '' }, { name: 'published', type: 'checkbox', label: 'Published', value: a.published !== 0 }];
const saveAssign = (id) => async (v) => { const body = { course_id: cid(), title: v.title, week: Number(v.week), instructions: v.instructions, due_at: v.due_at, weight: Number(v.weight), rubric: parseRubric(v.rubric), max_score: Number(v.max_score), resource_url: v.resource_url, published: v.published }; if (id) await patch('/assignments/' + id, body); else await post('/assignments', body); SW.route(); };
A['add-assign'] = (el) => SW.formModal({ title: 'New assignment', wide: true, fields: assignFields({}, Number(el.dataset.week)), onSubmit: saveAssign() });
A['edit-assign'] = (el) => { const a = find('assignments', el.dataset.id); SW.formModal({ title: 'Edit assignment', wide: true, fields: assignFields(a), onSubmit: saveAssign(a.id), extra: `<p><button class="linkbtn" type="button" data-act="del-assign" data-id="${esc(a.id)}">Delete this assignment</button></p>` }); };
A['del-assign'] = (el) => SW.confirm({ title: 'Delete assignment', text: 'Delete this assignment and its submissions?', danger: true, yes: 'Delete', onYes: async () => { await del('/assignments/' + el.dataset.id); SW.go('#/c/' + cid()); SW.route(); } });
const quizFields = (q = {}, qs = [], week) => [{ name: 'title', label: 'Title', value: q.title, required: true }, { name: 'week', type: 'number', label: 'Week', value: q.week || week || 1, min: 1 }, { name: 'instructions', type: 'textarea', label: 'Instructions', value: q.instructions }, { name: 'weight', type: 'number', label: 'Weight (%)', value: q.weight ?? 0, step: '0.5' }, { name: 'max_attempts', type: 'number', label: 'Attempts allowed', value: q.max_attempts || 1, min: 1 }, { name: 'time_limit_min', type: 'number', label: 'Suggested time (minutes)', value: q.time_limit_min || '', help: 'Advisory: it is shown to students but not enforced.' }, { name: 'questions', type: 'textarea', label: 'Questions', rows: 12, value: quizText(qs), help: 'Q: question text, then A: lines for each option. Put * before the correct option, e.g. A: *Ohm' }, { name: 'published', type: 'checkbox', label: 'Published', value: q.published !== 0 }];
const saveQuiz = (id) => async (v) => { const qs = parseQuiz(v.questions); const body = { course_id: cid(), title: v.title, week: Number(v.week), instructions: v.instructions, weight: Number(v.weight), max_attempts: Number(v.max_attempts), time_limit_min: Number(v.time_limit_min) || 0, published: v.published, questions: qs }; if (id) await patch('/quizzes/' + id, body); else await post('/quizzes', body); SW.route(); };
A['add-quiz'] = (el) => SW.formModal({ title: 'New quiz', wide: true, fields: quizFields({}, [], Number(el.dataset.week)), onSubmit: saveQuiz() });
A['edit-quiz'] = async (el) => { const q = find('quizzes', el.dataset.id), d = await api('/quizzes/' + q.id); SW.formModal({ title: 'Edit quiz', wide: true, fields: quizFields(d.quiz, d.questions), onSubmit: saveQuiz(q.id), extra: `<p><button class="linkbtn" type="button" data-act="del-quiz" data-id="${esc(q.id)}">Delete this quiz</button></p>` }); };
A['del-quiz'] = (el) => SW.confirm({ title: 'Delete quiz', text: 'Delete this quiz and all attempts?', danger: true, yes: 'Delete', onYes: async () => { await del('/quizzes/' + el.dataset.id); SW.go('#/c/' + cid()); SW.route(); } });
})();
