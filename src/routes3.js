// The classroom: course view, weeks, lessons, quizzes, forum, grading, cohorts, attendance,
// certificates, reports, calendar and file uploads.

import { add, first, all, run, isManager, need, courseInSchool, canTeach, safeUrl } from './core.js';
import { gradeSheets } from './grading.js';
import { json, fail, readBody, readBigBody, clean, uid, audit, notify, randomToken } from './lib.js';

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const weekNo = (v) => Math.min(60, Math.max(1, Math.floor(num(v, 1)) || 1));
const asBool = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

async function courseOr404(c, id) {
  const course = await courseInSchool(c, id);
  return course || null;
}
async function enrolment(c, courseId, studentId) {
  return first(c, "SELECT * FROM enrollments WHERE course_id=? AND student_id=? AND status='approved' ORDER BY enrolled_at DESC LIMIT 1", courseId, studentId);
}
// May this person see course content? Returns 'teacher' | 'student' | null
async function courseRole(c, course) {
  if (!c.user) return null;
  if (await canTeach(c, course.id)) return 'teacher';
  if (c.access.role === 'student' && (await enrolment(c, course.id, c.user.id))) return 'student';
  return null;
}
const parseJson = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

// ---------- my courses ----------
add('GET', '/api/me/courses', async (c) => {
  const g = need.user(c); if (g) return g;
  const role = c.access.role;
  if (role === 'student') {
    const rows = await all(c, `SELECT e.id AS enrollment_id,e.status,e.delivery_mode,e.cohort_id,co.id,co.title,co.summary,co.duration_weeks,co.programme_id,
                                      ch.name AS cohort_name,ch.starts_at,ch.venue
                                 FROM enrollments e JOIN courses co ON co.id=e.course_id LEFT JOIN cohorts ch ON ch.id=e.cohort_id
                                WHERE e.student_id=? AND e.school_id=? ORDER BY e.enrolled_at DESC`, c.user.id, c.school.id);
    for (const r of rows) {
      if (r.status !== 'approved') continue;
      const t = (await first(c, `SELECT (SELECT COUNT(*) FROM lessons WHERE course_id=? AND published=1)+(SELECT COUNT(*) FROM assignments WHERE course_id=? AND published=1)+(SELECT COUNT(*) FROM quizzes WHERE course_id=? AND published=1) AS n`, r.id, r.id, r.id)).n;
      const d = (await first(c, `SELECT (SELECT COUNT(*) FROM lesson_progress lp JOIN lessons l ON l.id=lp.lesson_id WHERE l.course_id=? AND l.published=1 AND lp.student_id=?)
                                  +(SELECT COUNT(*) FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.course_id=? AND a.published=1 AND s.student_id=?)
                                  +(SELECT COUNT(DISTINCT quiz_id) FROM quiz_attempts qa JOIN quizzes q ON q.id=qa.quiz_id WHERE q.course_id=? AND q.published=1 AND qa.student_id=?) AS n`, r.id, c.user.id, r.id, c.user.id, r.id, c.user.id)).n;
      r.progress = t ? Math.min(100, Math.round((d / t) * 100)) : 0;
    }
    return json({ role, courses: rows });
  }
  if (role === 'instructor' || isManager(c)) {
    const rows = isManager(c)
      ? await all(c, 'SELECT id,title,summary,status,duration_weeks FROM courses WHERE school_id=? ORDER BY title', c.school.id)
      : await all(c, `SELECT DISTINCT co.id,co.title,co.summary,co.status,co.duration_weeks FROM course_assignments ca JOIN courses co ON co.id=ca.course_id WHERE ca.instructor_id=? AND ca.school_id=? ORDER BY co.title`, c.user.id, c.school.id);
    for (const r of rows) {
      r.students = (await first(c, "SELECT COUNT(*) n FROM enrollments WHERE course_id=? AND status='approved'", r.id)).n;
      r.to_grade = (await first(c, "SELECT COUNT(*) n FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.course_id=? AND s.status='submitted'", r.id)).n;
    }
    return json({ role, courses: rows });
  }
  return json({ role, courses: [] });
});

// ---------- the course page ----------
add('GET', '/api/courses/:id/view', async (c) => {
  const g = need.user(c); if (g) return g;
  const course = await courseOr404(c, c.params.id);
  if (!course) return fail('Course not found.', 404);
  const prereq = course.prerequisite_course_id ? await first(c, 'SELECT id,title FROM courses WHERE id=?', course.prerequisite_course_id) : null;
  const base = { id: course.id, title: course.title, summary: course.summary, description: course.description, duration_weeks: course.duration_weeks,
    outcomes: course.outcomes, requirements: course.requirements, delivery_info: course.delivery_info, pass_mark: course.pass_mark, status: course.status,
    enrollment_limit: course.enrollment_limit, prerequisite: prereq };
  const role = await courseRole(c, course);
  if (!role) {
    const e = c.user ? await first(c, 'SELECT status,note FROM enrollments WHERE course_id=? AND student_id=? ORDER BY enrolled_at DESC LIMIT 1', course.id, c.user.id) : null;
    return json({ role: null, course: base, enrollment: e });
  }
  const teacher = role === 'teacher', pub = teacher ? '' : 'AND published=1';
  const [weekRows, lessons, assigns, quizzes, threads] = await Promise.all([
    all(c, 'SELECT week,title,overview,conclusion FROM course_weeks WHERE course_id=? ORDER BY week', course.id),
    all(c, `SELECT id,week,title,body,resource_url,kind,file_id,sort_order,published FROM lessons WHERE course_id=? ${pub} ORDER BY week,sort_order,updated_at`, course.id),
    all(c, `SELECT id,week,title,instructions,resource_url,due_at,rubric_json,max_score,weight,published FROM assignments WHERE course_id=? ${pub} ORDER BY week,created_at`, course.id),
    all(c, `SELECT id,week,title,instructions,time_limit_min,weight,max_attempts,published,(SELECT COUNT(*) FROM quiz_questions WHERE quiz_id=quizzes.id) AS questions FROM quizzes WHERE course_id=? ${pub} ORDER BY week,created_at`, course.id),
    all(c, 'SELECT week,COUNT(*) AS n FROM forum_posts WHERE course_id=? AND parent_id IS NULL GROUP BY week', course.id),
  ]);
  const out = { role, course: base, can_manage: isManager(c) };
  let myDone = new Set(), mySubs = new Map(), myBest = new Map(), myAtt = new Map();
  if (!teacher) {
    myDone = new Set((await all(c, 'SELECT lesson_id FROM lesson_progress WHERE student_id=?', c.user.id)).map((r) => r.lesson_id));
    mySubs = new Map((await all(c, 'SELECT assignment_id,status,score,feedback,rubric_scores,response_text,attachment_url,file_id,submitted_at FROM submissions WHERE student_id=?', c.user.id)).map((s) => [s.assignment_id, s]));
    for (const a of await all(c, 'SELECT quiz_id,MAX(score) AS score,MAX(max_score) AS max_score,COUNT(*) AS n FROM quiz_attempts WHERE student_id=? GROUP BY quiz_id', c.user.id)) myBest.set(a.quiz_id, a);
    out.enrollment = await enrolment(c, course.id, c.user.id);
  } else {
    for (const a of assigns) a.to_grade = (await first(c, "SELECT COUNT(*) n FROM submissions WHERE assignment_id=? AND status='submitted'", a.id)).n;
    for (const a of assigns) a.submissions = (await first(c, 'SELECT COUNT(*) n FROM submissions WHERE assignment_id=?', a.id)).n;
  }
  const maxWeek = Math.max(course.duration_weeks || 1, ...lessons.map((l) => l.week), ...assigns.map((a) => a.week), ...quizzes.map((q) => q.week), ...weekRows.map((w) => w.week), 1);
  const weeks = [];
  for (let w = 1; w <= Math.min(maxWeek, 60); w++) {
    const info = weekRows.find((x) => x.week === w) || { week: w, title: '', overview: '', conclusion: '' };
    weeks.push({
      ...info,
      lessons: lessons.filter((l) => l.week === w).map((l) => ({ ...l, done: myDone.has(l.id) })),
      assignments: assigns.filter((a) => a.week === w).map((a) => ({ ...a, rubric: parseJson(a.rubric_json, []), rubric_json: undefined, mine: mySubs.get(a.id) ? { ...mySubs.get(a.id), rubric_scores: parseJson(mySubs.get(a.id).rubric_scores, []) } : null })),
      quizzes: quizzes.filter((q) => q.week === w).map((q) => ({ ...q, mine: myBest.get(q.id) || null })),
      threads: (threads.find((t) => t.week === w) || { n: 0 }).n,
    });
  }
  out.weeks = weeks;
  out.general_threads = (threads.find((t) => t.week === 0) || { n: 0 }).n;
  if (!teacher) {
    const sheet = (await gradeSheets(c, course, [c.user.id]))[c.user.id];
    out.grades = sheet;
    const totalItems = lessons.length + assigns.length + quizzes.length;
    const doneItems = lessons.filter((l) => myDone.has(l.id)).length + assigns.filter((a) => mySubs.has(a.id)).length + quizzes.filter((q) => myBest.has(q.id)).length;
    out.progress = { done: doneItems, total: totalItems, percent: totalItems ? Math.round((doneItems / totalItems) * 100) : 0 };
    const e = out.enrollment;
    if (e && e.cohort_id) {
      out.cohort = await first(c, 'SELECT id,name,delivery_mode,starts_at,ends_at,venue,timetable FROM cohorts WHERE id=?', e.cohort_id);
      const rows = await all(c, 'SELECT status FROM attendance WHERE cohort_id=? AND student_id=?', e.cohort_id, c.user.id);
      out.attendance = { sessions: rows.length, present: rows.filter((r) => r.status === 'present' || r.status === 'late').length };
    }
    out.certificate = await first(c, "SELECT id,certificate_number,verification_code,issued_at,status FROM certificates WHERE student_id=? AND course_id=? ORDER BY issued_at DESC LIMIT 1", c.user.id, course.id);
  }
  return json(out);
});

// ---------- course details and weeks ----------
add('PATCH', '/api/courses/:id/details', async (c) => {
  const g = need.manager(c); if (g) return g;
  const course = await courseOr404(c, c.params.id);
  if (!course) return fail('Course not found.', 404);
  const d = await readBody(c.req);
  const status = ['draft', 'published', 'archived'].includes(d.status) ? d.status : course.status;
  let prereq = d.prerequisite_course_id === undefined ? course.prerequisite_course_id : (clean(d.prerequisite_course_id, 80) || null);
  if (prereq === course.id) prereq = null;
  if (prereq && !(await courseOr404(c, prereq))) return fail('The prerequisite must be a course in this school.');
  const pick = (k, max) => (d[k] !== undefined ? clean(d[k], max) : course[k]);
  await run(c, `UPDATE courses SET title=?,summary=?,description=?,outcomes=?,requirements=?,delivery_info=?,status=?,duration_weeks=?,pass_mark=?,enrollment_limit=?,prerequisite_course_id=? WHERE id=?`,
    clean(d.title, 160) || course.title, pick('summary', 500), pick('description', 6000), pick('outcomes', 4000), pick('requirements', 4000), pick('delivery_info', 2000),
    status, d.duration_weeks !== undefined ? Math.max(0, Math.min(60, Math.floor(num(d.duration_weeks)))) : course.duration_weeks,
    d.pass_mark !== undefined ? Math.min(100, Math.max(0, num(d.pass_mark, 50))) : course.pass_mark,
    d.enrollment_limit !== undefined ? (num(d.enrollment_limit) > 0 ? Math.floor(num(d.enrollment_limit)) : null) : course.enrollment_limit, prereq, course.id);
  await audit(c.env, c.school.id, c.user.id, 'course.edited', 'course', course.id);
  return json({ message: 'Course saved.' });
});

add('PUT', '/api/courses/:id/weeks/:week', async (c) => {
  const g = need.user(c); if (g) return g;
  const course = await courseOr404(c, c.params.id);
  if (!course || !(await canTeach(c, course.id))) return fail('You cannot edit this course.', 403);
  const d = await readBody(c.req), w = weekNo(c.params.week);
  await run(c, `INSERT INTO course_weeks(course_id,week,school_id,title,overview,conclusion) VALUES(?,?,?,?,?,?)
                ON CONFLICT(course_id,week) DO UPDATE SET title=excluded.title,overview=excluded.overview,conclusion=excluded.conclusion`,
    course.id, w, c.school.id, clean(d.title, 160), clean(d.overview, 6000), clean(d.conclusion, 4000));
  return json({ message: 'Week saved.' });
});

// ---------- lessons ----------
const lessonFor = async (c, id) => first(c, 'SELECT l.* FROM lessons l WHERE l.id=? AND l.school_id=?', id, c.school.id);
add('PATCH', '/api/lessons/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const l = await lessonFor(c, c.params.id);
  if (!l || !(await canTeach(c, l.course_id))) return fail('Lesson not found.', 404);
  const d = await readBody(c.req);
  await run(c, 'UPDATE lessons SET title=?,body=?,resource_url=?,kind=?,week=?,sort_order=?,published=?,file_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',
    clean(d.title, 200) || l.title, d.body !== undefined ? clean(d.body, 12000) : l.body, d.resource_url !== undefined ? safeUrl(d.resource_url) : l.resource_url,
    ['reading', 'video', 'file', 'link', 'page'].includes(d.kind) ? d.kind : l.kind, d.week !== undefined ? weekNo(d.week) : l.week,
    d.sort_order !== undefined ? Math.floor(num(d.sort_order)) : l.sort_order, d.published !== undefined ? asBool(d.published) : l.published,
    d.file_id !== undefined ? (clean(d.file_id, 80) || null) : l.file_id, l.id);
  return json({ message: 'Lesson saved.' });
});
add('DELETE', '/api/lessons/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const l = await lessonFor(c, c.params.id);
  if (!l || !(await canTeach(c, l.course_id))) return fail('Lesson not found.', 404);
  await run(c, 'DELETE FROM lessons WHERE id=?', l.id);
  return json({ message: 'Lesson deleted.' });
});
add('POST', '/api/lessons/:id/complete', async (c) => {
  const g = need.student(c); if (g) return g;
  const l = await lessonFor(c, c.params.id);
  if (!l || !(await enrolment(c, l.course_id, c.user.id))) return fail('Lesson not found.', 404);
  const d = await readBody(c.req);
  if (d.done === false) await run(c, 'DELETE FROM lesson_progress WHERE student_id=? AND lesson_id=?', c.user.id, l.id);
  else await run(c, 'INSERT OR IGNORE INTO lesson_progress(student_id,lesson_id) VALUES(?,?)', c.user.id, l.id);
  return json({ ok: true });
});

// ---------- assignments ----------
const assignFor = async (c, id) => first(c, 'SELECT * FROM assignments WHERE id=? AND school_id=?', id, c.school.id);
add('PATCH', '/api/assignments/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const a = await assignFor(c, c.params.id);
  if (!a || !(await canTeach(c, a.course_id))) return fail('Assignment not found.', 404);
  const d = await readBody(c.req);
  const rubric = Array.isArray(d.rubric) ? d.rubric.slice(0, 30).map((r) => ({ criterion: clean(r.criterion, 200), points: Math.max(0, num(r.points)), description: clean(r.description, 400) })) : null;
  const max = rubric && rubric.length ? rubric.reduce((t, r) => t + r.points, 0) || a.max_score : (d.max_score !== undefined ? Math.max(1, num(d.max_score, a.max_score)) : a.max_score);
  await run(c, 'UPDATE assignments SET title=?,instructions=?,resource_url=?,due_at=?,rubric_json=?,max_score=?,weight=?,week=?,published=? WHERE id=?',
    clean(d.title, 200) || a.title, d.instructions !== undefined ? clean(d.instructions, 8000) : a.instructions, d.resource_url !== undefined ? safeUrl(d.resource_url) : a.resource_url,
    d.due_at !== undefined ? (clean(d.due_at, 40) || null) : a.due_at, rubric ? JSON.stringify(rubric) : a.rubric_json, max,
    d.weight !== undefined ? Math.max(0, num(d.weight)) : a.weight, d.week !== undefined ? weekNo(d.week) : a.week, d.published !== undefined ? asBool(d.published) : a.published, a.id);
  return json({ message: 'Assignment saved.' });
});
add('DELETE', '/api/assignments/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const a = await assignFor(c, c.params.id);
  if (!a || !(await canTeach(c, a.course_id))) return fail('Assignment not found.', 404);
  await run(c, 'DELETE FROM assignments WHERE id=?', a.id);
  return json({ message: 'Assignment deleted.' });
});
add('GET', '/api/assignments/:id/submissions', async (c) => {
  const g = need.user(c); if (g) return g;
  const a = await assignFor(c, c.params.id);
  if (!a || !(await canTeach(c, a.course_id))) return fail('Assignment not found.', 404);
  const rows = await all(c, `SELECT s.id,s.status,s.score,s.feedback,s.rubric_scores,s.response_text,s.attachment_url,s.file_id,s.submitted_at,u.full_name,u.email,f.name AS file_name
                               FROM submissions s JOIN users u ON u.id=s.student_id LEFT JOIN files f ON f.id=s.file_id WHERE s.assignment_id=? ORDER BY s.status='submitted' DESC,u.full_name`, a.id);
  const missing = await all(c, `SELECT u.id,u.full_name,u.email FROM enrollments e JOIN users u ON u.id=e.student_id WHERE e.course_id=? AND e.status='approved'
                                  AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.assignment_id=? AND s.student_id=u.id) ORDER BY u.full_name`, a.course_id, a.id);
  return json({ assignment: { id: a.id, title: a.title, max_score: a.max_score, rubric: parseJson(a.rubric_json, []) }, submissions: rows.map((r) => ({ ...r, rubric_scores: parseJson(r.rubric_scores, []) })), missing });
});

// ---------- quizzes ----------
const quizFor = async (c, id) => first(c, 'SELECT * FROM quizzes WHERE id=? AND school_id=?', id, c.school.id);
function cleanQuestions(list) {
  return (Array.isArray(list) ? list : []).slice(0, 100).map((q, i) => {
    const options = (Array.isArray(q.options) ? q.options : []).map((o) => clean(o, 300)).filter(Boolean).slice(0, 8);
    return { text: clean(q.text, 800), options, correct: Math.min(Math.max(0, Math.floor(num(q.correct))), Math.max(0, options.length - 1)), marks: Math.max(0, num(q.marks, 1)), sort_order: i };
  }).filter((q) => q.text && q.options.length >= 2);
}
async function writeQuestions(c, quizId, qs) {
  const stmts = [c.env.DB.prepare('DELETE FROM quiz_questions WHERE quiz_id=?').bind(quizId)];
  for (const q of qs) stmts.push(c.env.DB.prepare('INSERT INTO quiz_questions(id,quiz_id,sort_order,text,options_json,correct,marks) VALUES(?,?,?,?,?,?,?)').bind(uid(), quizId, q.sort_order, q.text, JSON.stringify(q.options), q.correct, q.marks));
  await c.env.DB.batch(stmts);
}
add('POST', '/api/quizzes', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const course = await courseOr404(c, clean(d.course_id, 80));
  if (!course || !(await canTeach(c, course.id))) return fail('You cannot add quizzes to this course.', 403);
  const title = clean(d.title, 200); if (!title) return fail('Quiz title is required.');
  const qs = cleanQuestions(d.questions);
  if (d.published && !qs.length) return fail('Add at least one question (with two or more options) before publishing.');
  const id = uid();
  await run(c, 'INSERT INTO quizzes(id,school_id,course_id,week,title,instructions,time_limit_min,weight,max_attempts,published,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    id, c.school.id, course.id, weekNo(d.week), title, clean(d.instructions, 2000), num(d.time_limit_min) > 0 ? Math.floor(num(d.time_limit_min)) : null,
    Math.max(0, num(d.weight)), Math.max(1, Math.floor(num(d.max_attempts, 1))), asBool(d.published), c.user.id);
  await writeQuestions(c, id, qs);
  return json({ id, message: 'Quiz saved.' }, 201);
});
add('PATCH', '/api/quizzes/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const q = await quizFor(c, c.params.id);
  if (!q || !(await canTeach(c, q.course_id))) return fail('Quiz not found.', 404);
  const d = await readBody(c.req);
  await run(c, 'UPDATE quizzes SET title=?,instructions=?,week=?,time_limit_min=?,weight=?,max_attempts=?,published=? WHERE id=?',
    clean(d.title, 200) || q.title, d.instructions !== undefined ? clean(d.instructions, 2000) : q.instructions, d.week !== undefined ? weekNo(d.week) : q.week,
    d.time_limit_min !== undefined ? (num(d.time_limit_min) > 0 ? Math.floor(num(d.time_limit_min)) : null) : q.time_limit_min,
    d.weight !== undefined ? Math.max(0, num(d.weight)) : q.weight, d.max_attempts !== undefined ? Math.max(1, Math.floor(num(d.max_attempts, 1))) : q.max_attempts,
    d.published !== undefined ? asBool(d.published) : q.published, q.id);
  if (Array.isArray(d.questions)) await writeQuestions(c, q.id, cleanQuestions(d.questions));
  return json({ message: 'Quiz saved.' });
});
add('DELETE', '/api/quizzes/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const q = await quizFor(c, c.params.id);
  if (!q || !(await canTeach(c, q.course_id))) return fail('Quiz not found.', 404);
  await run(c, 'DELETE FROM quizzes WHERE id=?', q.id);
  return json({ message: 'Quiz deleted.' });
});
add('GET', '/api/quizzes/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const q = await quizFor(c, c.params.id);
  if (!q) return fail('Quiz not found.', 404);
  const teacher = await canTeach(c, q.course_id);
  if (!teacher && !(c.access.role === 'student' && q.published && (await enrolment(c, q.course_id, c.user.id)))) return fail('Quiz not found.', 404);
  const qs = (await all(c, 'SELECT id,text,options_json,correct,marks FROM quiz_questions WHERE quiz_id=? ORDER BY sort_order', q.id))
    .map((r) => ({ id: r.id, text: r.text, options: parseJson(r.options_json, []), marks: r.marks, ...(teacher ? { correct: r.correct } : {}) }));
  const out = { quiz: { id: q.id, course_id: q.course_id, title: q.title, instructions: q.instructions, time_limit_min: q.time_limit_min, week: q.week, weight: q.weight, max_attempts: q.max_attempts, published: q.published }, questions: qs };
  if (teacher) out.attempts = await all(c, `SELECT u.id AS student_id,u.full_name,MAX(a.score) AS best,MAX(a.max_score) AS max_score,COUNT(*) AS attempts FROM quiz_attempts a JOIN users u ON u.id=a.student_id WHERE a.quiz_id=? GROUP BY u.id ORDER BY u.full_name`, q.id);
  else {
    const rows = await all(c, 'SELECT attempt_no,score,max_score,submitted_at FROM quiz_attempts WHERE quiz_id=? AND student_id=? ORDER BY attempt_no', q.id, c.user.id);
    out.my_attempts = rows; out.attempts_left = Math.max(0, q.max_attempts - rows.length);
  }
  return json(out);
});
add('POST', '/api/quizzes/:id/attempt', async (c) => {
  const g = need.student(c); if (g) return g;
  const q = await quizFor(c, c.params.id);
  if (!q || !q.published || !(await enrolment(c, q.course_id, c.user.id))) return fail('Quiz not found.', 404);
  const used = (await first(c, 'SELECT COUNT(*) n FROM quiz_attempts WHERE quiz_id=? AND student_id=?', q.id, c.user.id)).n;
  if (used >= q.max_attempts) return fail('You have used all your attempts. Ask your instructor to reset the quiz if needed.', 409);
  const d = await readBody(c.req);
  const qs = await all(c, 'SELECT id,correct,marks FROM quiz_questions WHERE quiz_id=? ORDER BY sort_order', q.id);
  const given = d.answers && typeof d.answers === 'object' ? d.answers : {};
  let score = 0, max = 0; const review = [];
  for (const x of qs) {
    max += x.marks; const pick = given[x.id] === undefined || given[x.id] === null || given[x.id] === '' ? null : Math.floor(num(given[x.id], -1));
    const right = pick === x.correct; if (right) score += x.marks;
    review.push({ id: x.id, correct: x.correct, picked: pick, right });
  }
  await run(c, 'INSERT INTO quiz_attempts(id,school_id,quiz_id,student_id,attempt_no,answers_json,score,max_score) VALUES(?,?,?,?,?,?,?,?)',
    uid(), c.school.id, q.id, c.user.id, used + 1, JSON.stringify(given), score, max);
  return json({ score, max_score: max, percent: max ? Math.round((score / max) * 100) : 0, review, attempts_left: q.max_attempts - used - 1 }, 201);
});
add('DELETE', '/api/quizzes/:id/attempts/:student', async (c) => {
  const g = need.user(c); if (g) return g;
  const q = await quizFor(c, c.params.id);
  if (!q || !(await canTeach(c, q.course_id))) return fail('Quiz not found.', 404);
  await run(c, 'DELETE FROM quiz_attempts WHERE quiz_id=? AND student_id=?', q.id, c.params.student);
  return json({ message: 'Attempts cleared. The student can try again.' });
});

// ---------- forum ----------
add('GET', '/api/courses/:id/forum', async (c) => {
  const g = need.user(c); if (g) return g;
  const course = await courseOr404(c, c.params.id);
  if (!course || !(await courseRole(c, course))) return fail('Course not found.', 404);
  const week = c.url.searchParams.get('week');
  const threadId = clean(c.url.searchParams.get('thread'), 80);
  if (threadId) {
    const t = await first(c, 'SELECT p.id,p.title,p.body,p.week,p.created_at,p.user_id,u.full_name FROM forum_posts p JOIN users u ON u.id=p.user_id WHERE p.id=? AND p.course_id=? AND p.parent_id IS NULL', threadId, course.id);
    if (!t) return fail('Discussion not found.', 404);
    const replies = await all(c, 'SELECT p.id,p.body,p.created_at,p.user_id,u.full_name FROM forum_posts p JOIN users u ON u.id=p.user_id WHERE p.parent_id=? ORDER BY p.created_at', t.id);
    return json({ thread: t, replies, me: c.user.id });
  }
  const rows = await all(c, `SELECT p.id,p.week,p.title,p.body,p.created_at,u.full_name,(SELECT COUNT(*) FROM forum_posts r WHERE r.parent_id=p.id) AS replies
                               FROM forum_posts p JOIN users u ON u.id=p.user_id WHERE p.course_id=? AND p.parent_id IS NULL ${week !== null ? 'AND p.week=?' : ''} ORDER BY p.created_at DESC LIMIT 100`,
    ...(week !== null ? [course.id, Math.floor(num(week))] : [course.id]));
  return json({ threads: rows });
});
add('POST', '/api/forum', async (c) => {
  const g = need.user(c); if (g) return g;
  const d = await readBody(c.req);
  const course = await courseOr404(c, clean(d.course_id, 80));
  if (!course || !(await courseRole(c, course))) return fail('Course not found.', 404);
  const body = clean(d.body, 4000); if (!body) return fail('Write a message first.');
  let parent = null, title = clean(d.title, 200), week = Math.max(0, Math.min(60, Math.floor(num(d.week))));
  if (d.parent_id) {
    parent = await first(c, 'SELECT id,week,user_id,title FROM forum_posts WHERE id=? AND course_id=? AND parent_id IS NULL', clean(d.parent_id, 80), course.id);
    if (!parent) return fail('That discussion no longer exists.', 404);
    week = parent.week; title = '';
  } else if (!title) return fail('Give the discussion a title.');
  const id = uid();
  await run(c, 'INSERT INTO forum_posts(id,school_id,course_id,week,parent_id,user_id,title,body) VALUES(?,?,?,?,?,?,?,?)', id, c.school.id, course.id, week, parent ? parent.id : null, c.user.id, title, body);
  if (parent && parent.user_id !== c.user.id) await notify(c.env, { userId: parent.user_id, schoolId: c.school.id, title: `${c.user.full_name} replied to "${parent.title}"`, body: body.slice(0, 200), link: `/s/${c.school.slug}#course=${course.id}` });
  return json({ id, message: 'Posted.' }, 201);
});
add('DELETE', '/api/forum/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const p = await first(c, 'SELECT id,course_id,user_id FROM forum_posts WHERE id=? AND school_id=?', c.params.id, c.school.id);
  if (!p) return fail('Not found.', 404);
  if (p.user_id !== c.user.id && !(await canTeach(c, p.course_id))) return fail('You cannot delete this post.', 403);
  await run(c, 'DELETE FROM forum_posts WHERE id=? OR parent_id=?', p.id, p.id);
  return json({ message: 'Deleted.' });
});

// ---------- gradebook ----------
add('GET', '/api/courses/:id/gradebook', async (c) => {
  const g = need.user(c); if (g) return g;
  const course = await courseOr404(c, c.params.id);
  if (!course || !(await canTeach(c, course.id))) return fail('Course not found.', 404);
  const students = await all(c, `SELECT u.id,u.full_name,u.email,e.cohort_id FROM enrollments e JOIN users u ON u.id=e.student_id WHERE e.course_id=? AND e.status='approved' ORDER BY u.full_name`, course.id);
  const sheets = await gradeSheets(c, course, students.map((s) => s.id));
  const columns = (students[0] ? sheets[students[0].id].items : (await gradeSheets(c, course, ['-']))['-'].items).map((i) => ({ type: i.type, id: i.id, title: i.title, week: i.week, weight: i.weight }));
  const certs = await all(c, "SELECT student_id,status FROM certificates WHERE course_id=? AND status='issued'", course.id);
  return json({ course: { id: course.id, title: course.title, pass_mark: course.pass_mark }, columns,
    rows: students.map((s) => ({ ...s, cells: sheets[s.id].items.map((i) => ({ pct: i.pct, state: i.state })), final: sheets[s.id].final, complete: sheets[s.id].complete, passed: sheets[s.id].passed, certificate: certs.some((x) => x.student_id === s.id) })) });
});

// ---------- cohorts and attendance ----------
const cohortFor = async (c, id) => first(c, 'SELECT * FROM cohorts WHERE id=? AND school_id=?', id, c.school.id);
async function canRunCohort(c, cohort) {
  if (isManager(c)) return true;
  return !!(await first(c, 'SELECT id FROM course_assignments WHERE instructor_id=? AND school_id=? AND course_id=? AND (cohort_id=? OR cohort_id IS NULL)', c.user.id, c.school.id, cohort.course_id, cohort.id));
}
add('GET', '/api/courses/:id/cohorts', async (c) => {
  const g = need.user(c); if (g) return g;
  const course = await courseOr404(c, c.params.id);
  if (!course || !(await canTeach(c, course.id))) return fail('Course not found.', 404);
  const rows = await all(c, `SELECT ch.*,(SELECT COUNT(*) FROM enrollments e WHERE e.cohort_id=ch.id AND e.status='approved') AS students,
                                    (SELECT GROUP_CONCAT(u.full_name,', ') FROM course_assignments ca JOIN users u ON u.id=ca.instructor_id WHERE ca.cohort_id=ch.id) AS instructors
                               FROM cohorts ch WHERE ch.course_id=? AND ch.school_id=? ORDER BY ch.starts_at DESC, ch.name`, course.id, c.school.id);
  return json({ cohorts: rows });
});
add('POST', '/api/courses/:id/cohorts', async (c) => {
  const g = need.manager(c); if (g) return g;
  const course = await courseOr404(c, c.params.id);
  if (!course) return fail('Course not found.', 404);
  const d = await readBody(c.req);
  const name = clean(d.name, 120); if (!name) return fail('Give the cohort a name, e.g. Beginner Cohort 001.');
  const id = uid();
  await run(c, 'INSERT INTO cohorts(id,school_id,course_id,name,delivery_mode,capacity,starts_at,ends_at,venue,timetable) VALUES(?,?,?,?,?,?,?,?,?,?)',
    id, c.school.id, course.id, name, d.delivery_mode === 'self-paced' ? 'self-paced' : 'instructor-led', num(d.capacity) > 0 ? Math.floor(num(d.capacity)) : null,
    clean(d.starts_at, 20) || null, clean(d.ends_at, 20) || null, clean(d.venue, 200), clean(d.timetable, 500));
  if (d.instructor_id) await run(c, "INSERT INTO course_assignments(id,school_id,course_id,instructor_id,cohort_id,assigned_by) SELECT ?,?,?,user_id,?,? FROM school_memberships WHERE school_id=? AND user_id=? AND school_role='instructor' AND status='active'", uid(), c.school.id, course.id, id, c.user.id, c.school.id, clean(d.instructor_id, 80));
  await audit(c.env, c.school.id, c.user.id, 'cohort.created', 'cohort', id, name);
  return json({ id, message: 'Cohort created.' }, 201);
});
add('PATCH', '/api/cohorts/:id', async (c) => {
  const g = need.manager(c); if (g) return g;
  const ch = await cohortFor(c, c.params.id);
  if (!ch) return fail('Cohort not found.', 404);
  const d = await readBody(c.req);
  await run(c, 'UPDATE cohorts SET name=?,capacity=?,starts_at=?,ends_at=?,venue=?,timetable=?,status=? WHERE id=?',
    clean(d.name, 120) || ch.name, d.capacity !== undefined ? (num(d.capacity) > 0 ? Math.floor(num(d.capacity)) : null) : ch.capacity,
    d.starts_at !== undefined ? (clean(d.starts_at, 20) || null) : ch.starts_at, d.ends_at !== undefined ? (clean(d.ends_at, 20) || null) : ch.ends_at,
    d.venue !== undefined ? clean(d.venue, 200) : ch.venue, d.timetable !== undefined ? clean(d.timetable, 500) : ch.timetable,
    ['active', 'completed', 'archived'].includes(d.status) ? d.status : ch.status, ch.id);
  return json({ message: 'Cohort saved.' });
});
add('POST', '/api/cohorts/:id/instructor', async (c) => {
  const g = need.manager(c); if (g) return g;
  const ch = await cohortFor(c, c.params.id);
  const d = await readBody(c.req);
  const inst = await first(c, "SELECT user_id FROM school_memberships WHERE school_id=? AND user_id=? AND school_role='instructor' AND status='active'", c.school.id, clean(d.instructor_id, 80));
  if (!ch || !inst) return fail('Choose an approved instructor and a cohort from this school.');
  if (await first(c, 'SELECT id FROM course_assignments WHERE course_id=? AND instructor_id=? AND cohort_id=?', ch.course_id, inst.user_id, ch.id)) return fail('That instructor already teaches this cohort.', 409);
  await run(c, 'INSERT INTO course_assignments(id,school_id,course_id,instructor_id,cohort_id,assigned_by) VALUES(?,?,?,?,?,?)', uid(), c.school.id, ch.course_id, inst.user_id, ch.id, c.user.id);
  await notify(c.env, { userId: inst.user_id, schoolId: c.school.id, title: `You were assigned to ${ch.name}`, link: `/s/${c.school.slug}#course=${ch.course_id}`, email: true });
  return json({ message: 'Instructor assigned to the cohort.' }, 201);
});
add('GET', '/api/cohorts/:id/attendance', async (c) => {
  const g = need.user(c); if (g) return g;
  const ch = await cohortFor(c, c.params.id);
  if (!ch || !(await canRunCohort(c, ch))) return fail('Cohort not found.', 404);
  const date = clean(c.url.searchParams.get('date'), 10);
  const students = await all(c, `SELECT u.id,u.full_name FROM enrollments e JOIN users u ON u.id=e.student_id WHERE e.cohort_id=? AND e.status='approved' ORDER BY u.full_name`, ch.id);
  const marks = date ? await all(c, 'SELECT student_id,status FROM attendance WHERE cohort_id=? AND session_date=?', ch.id, date) : [];
  const summary = await all(c, `SELECT student_id,COUNT(*) AS sessions,SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) AS present FROM attendance WHERE cohort_id=? GROUP BY student_id`, ch.id);
  const dates = await all(c, 'SELECT DISTINCT session_date FROM attendance WHERE cohort_id=? ORDER BY session_date DESC LIMIT 60', ch.id);
  return json({ cohort: { id: ch.id, name: ch.name }, students: students.map((s) => ({ ...s, status: (marks.find((m) => m.student_id === s.id) || {}).status || null, ...(summary.find((m) => m.student_id === s.id) || { sessions: 0, present: 0 }) })), dates: dates.map((d2) => d2.session_date) });
});
add('POST', '/api/cohorts/:id/attendance', async (c) => {
  const g = need.user(c); if (g) return g;
  const ch = await cohortFor(c, c.params.id);
  if (!ch || !(await canRunCohort(c, ch))) return fail('Cohort not found.', 404);
  const d = await readBody(c.req);
  const date = clean(d.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Choose the session date.');
  const marks = (Array.isArray(d.marks) ? d.marks : []).filter((m) => ['present', 'absent', 'late', 'excused'].includes(m.status));
  if (!marks.length) return fail('Mark at least one student.');
  const ok = new Set((await all(c, "SELECT student_id FROM enrollments WHERE cohort_id=? AND status='approved'", ch.id)).map((r) => r.student_id));
  const stmts = marks.filter((m) => ok.has(m.student_id)).map((m) => c.env.DB.prepare(
    `INSERT INTO attendance(id,school_id,cohort_id,student_id,session_date,status,marked_by) VALUES(?,?,?,?,?,?,?)
     ON CONFLICT(cohort_id,student_id,session_date) DO UPDATE SET status=excluded.status,marked_by=excluded.marked_by`).bind(uid(), c.school.id, ch.id, m.student_id, date, m.status, c.user.id));
  if (stmts.length) await c.env.DB.batch(stmts);
  return json({ message: `Attendance saved for ${stmts.length} students.` });
});

// ---------- enrolments (administration) ----------
add('GET', '/api/admin/enrollments', async (c) => {
  const g = need.manager(c); if (g) return g;
  const status = clean(c.url.searchParams.get('status'), 20);
  const rows = await all(c, `SELECT e.id,e.status,e.delivery_mode,e.note,e.enrolled_at,e.cohort_id,e.course_id,u.id AS student_id,u.full_name,u.email,co.title AS course_title,co.prerequisite_course_id,
                                    ch.name AS cohort_name,
                                    CASE WHEN co.prerequisite_course_id IS NULL THEN 1 WHEN EXISTS (SELECT 1 FROM certificates ce WHERE ce.student_id=e.student_id AND ce.course_id=co.prerequisite_course_id AND ce.status='issued') THEN 1 ELSE 0 END AS prereq_met
                               FROM enrollments e JOIN users u ON u.id=e.student_id JOIN courses co ON co.id=e.course_id LEFT JOIN cohorts ch ON ch.id=e.cohort_id
                              WHERE e.school_id=? ${status ? 'AND e.status=?' : ''} ORDER BY e.status='pending' DESC,e.enrolled_at DESC LIMIT 300`, ...(status ? [c.school.id, status] : [c.school.id]));
  return json({ enrollments: rows });
});
add('POST', '/api/admin/enroll', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  const course = await courseOr404(c, clean(d.course_id, 80));
  const stu = await first(c, "SELECT user_id FROM school_memberships WHERE school_id=? AND user_id=? AND school_role='student' AND status='active'", c.school.id, clean(d.student_id, 80));
  if (!course || !stu) return fail('Choose a course and one of your students.');
  const ch = d.cohort_id ? await cohortFor(c, clean(d.cohort_id, 80)) : null;
  if (d.cohort_id && (!ch || ch.course_id !== course.id)) return fail('That cohort does not belong to this course.');
  if (ch && ch.capacity && (await first(c, "SELECT COUNT(*) n FROM enrollments WHERE cohort_id=? AND status='approved'", ch.id)).n >= ch.capacity) return fail('That cohort is full.', 409);
  const existing = await first(c, 'SELECT id FROM enrollments WHERE student_id=? AND course_id=? AND cohort_id IS ?', stu.user_id, course.id, ch ? ch.id : null);
  if (existing) await run(c, "UPDATE enrollments SET status='approved' WHERE id=?", existing.id);
  else await run(c, "INSERT INTO enrollments(id,school_id,student_id,course_id,cohort_id,delivery_mode,status) VALUES(?,?,?,?,?,?,'approved')", uid(), c.school.id, stu.user_id, course.id, ch ? ch.id : null, ch ? ch.delivery_mode : 'self-paced');
  await notify(c.env, { userId: stu.user_id, schoolId: c.school.id, title: `You are enrolled in ${course.title}`, link: `/s/${c.school.slug}#course=${course.id}`, email: true });
  return json({ message: 'Student enrolled.' }, 201);
});

// ---------- certificates ----------
const certNo = () => 'SW-' + new Date().getUTCFullYear() + '-' + randomToken(5).replace(/[^A-Za-z0-9]/g, 'X').toUpperCase().slice(0, 6);
add('GET', '/api/courses/:id/eligibility', async (c) => {
  const g = need.user(c); if (g) return g;
  const course = await courseOr404(c, c.params.id);
  if (!course || !(await canTeach(c, course.id))) return fail('Course not found.', 404);
  const students = await all(c, "SELECT u.id,u.full_name,u.email FROM enrollments e JOIN users u ON u.id=e.student_id WHERE e.course_id=? AND e.status='approved' ORDER BY u.full_name", course.id);
  const sheets = await gradeSheets(c, course, students.map((s) => s.id));
  const certs = await all(c, 'SELECT id,student_id,certificate_number,verification_code,status,issued_at FROM certificates WHERE course_id=? ORDER BY issued_at DESC', course.id);
  return json({ course: { id: course.id, title: course.title, pass_mark: course.pass_mark },
    students: students.map((s) => ({ ...s, final: sheets[s.id].final, complete: sheets[s.id].complete, passed: sheets[s.id].passed, certificate: certs.find((x) => x.student_id === s.id) || null })) });
});
add('POST', '/api/certificates', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  const course = await courseOr404(c, clean(d.course_id, 80));
  const stu = course && await enrolment(c, course.id, clean(d.student_id, 80));
  if (!course || !stu) return fail('Choose a course and an approved student.');
  const sheet = (await gradeSheets(c, course, [stu.student_id]))[stu.student_id];
  if (!sheet.passed && !d.force) return fail(`This student has not met the completion standard (final ${sheet.final ?? 'n/a'}%, pass mark ${course.pass_mark}%, ${sheet.complete ? 'all work marked' : 'some work still missing or unmarked'}). Tick "approve anyway" only if you have decided to waive it.`, 409);
  const old = await first(c, "SELECT id FROM certificates WHERE student_id=? AND course_id=? AND status='issued'", stu.student_id, course.id);
  if (old && !d.reissue) return fail('A certificate was already issued. Use reissue to replace it.', 409);
  const id = uid(), num2 = certNo(), code = randomToken(12).replace(/[^A-Za-z0-9]/g, 'x');
  const stmts = [];
  if (old) stmts.push(c.env.DB.prepare("UPDATE certificates SET status='revoked',revoked_at=CURRENT_TIMESTAMP WHERE id=?").bind(old.id));
  stmts.push(c.env.DB.prepare("INSERT INTO certificates(id,school_id,student_id,course_id,certificate_number,status,approved_by,verification_code,final_score) VALUES(?,?,?,?,?,'issued',?,?,?)").bind(id, c.school.id, stu.student_id, course.id, num2, c.user.id, code, sheet.final));
  await c.env.DB.batch(stmts);
  await audit(c.env, c.school.id, c.user.id, old ? 'certificate.reissued' : 'certificate.issued', 'certificate', id, num2);
  await notify(c.env, { userId: stu.student_id, schoolId: c.school.id, title: `Your certificate for ${course.title} is ready`, body: `Certificate number ${num2}`, link: `/s/${c.school.slug}#certificates`, email: true });
  return json({ id, certificate_number: num2, message: 'Certificate issued.' }, 201);
});
add('PATCH', '/api/certificates/:id', async (c) => {
  const g = need.manager(c); if (g) return g;
  const d = await readBody(c.req);
  const ce = await first(c, 'SELECT id,status FROM certificates WHERE id=? AND school_id=?', c.params.id, c.school.id);
  if (!ce) return fail('Certificate not found.', 404);
  if (d.status === 'revoked') await run(c, "UPDATE certificates SET status='revoked',revoked_at=CURRENT_TIMESTAMP WHERE id=?", ce.id);
  else if (d.status === 'issued') await run(c, "UPDATE certificates SET status='issued',revoked_at=NULL WHERE id=?", ce.id);
  else return fail('Status must be issued or revoked.');
  await audit(c.env, c.school.id, c.user.id, 'certificate.' + d.status, 'certificate', ce.id);
  return json({ message: 'Certificate ' + d.status + '.' });
});
add('GET', '/api/me/certificates', async (c) => {
  const g = need.user(c); if (g) return g;
  const rows = await all(c, `SELECT ce.id,ce.certificate_number,ce.verification_code,ce.issued_at,ce.status,ce.final_score,co.title AS course_title,s.name AS school_name,u.full_name
                               FROM certificates ce JOIN courses co ON co.id=ce.course_id JOIN schools s ON s.id=ce.school_id JOIN users u ON u.id=ce.student_id
                              WHERE ce.student_id=? ORDER BY ce.issued_at DESC`, c.user.id);
  return json({ certificates: rows });
});

// ---------- reports ----------
add('GET', '/api/reports/summary', async (c) => {
  const g = need.manager(c); if (g) return g;
  const sid = c.school.id;
  const courses = await all(c, `SELECT co.id,co.title,co.status,
      (SELECT COUNT(*) FROM enrollments e WHERE e.course_id=co.id AND e.status='approved') AS enrolled,
      (SELECT COUNT(*) FROM enrollments e WHERE e.course_id=co.id AND e.status='pending') AS pending,
      (SELECT COUNT(*) FROM certificates ce WHERE ce.course_id=co.id AND ce.status='issued') AS certificates,
      (SELECT COUNT(*) FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.course_id=co.id AND s.status='submitted') AS to_grade,
      (SELECT ROUND(AVG(s.score*100.0/a.max_score),1) FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE a.course_id=co.id AND s.status='graded') AS avg_assignment
    FROM courses co WHERE co.school_id=? ORDER BY co.title`, sid);
  const instructors = await all(c, `SELECT u.id,u.full_name,u.email,
      (SELECT COUNT(DISTINCT ca.course_id) FROM course_assignments ca WHERE ca.instructor_id=u.id AND ca.school_id=?) AS courses,
      (SELECT COUNT(*) FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE s.graded_by=u.id AND a.school_id=?) AS graded
    FROM school_memberships m JOIN users u ON u.id=m.user_id WHERE m.school_id=? AND m.school_role='instructor' AND m.status='active' ORDER BY u.full_name`, sid, sid, sid);
  return json({ courses, instructors });
});

// ---------- calendar ----------
add('GET', '/api/me/calendar', async (c) => {
  const g = need.user(c); if (g) return g;
  if (!c.school) return json({ events: [] });
  const student = c.access.role === 'student';
  const courseIds = student
    ? (await all(c, "SELECT course_id AS id FROM enrollments WHERE student_id=? AND school_id=? AND status='approved'", c.user.id, c.school.id)).map((r) => r.id)
    : (isManager(c) ? await all(c, 'SELECT id FROM courses WHERE school_id=?', c.school.id) : await all(c, 'SELECT DISTINCT course_id AS id FROM course_assignments WHERE instructor_id=? AND school_id=?', c.user.id, c.school.id)).map((r) => r.id);
  if (!courseIds.length) return json({ events: [] });
  const ph = courseIds.map(() => '?').join(',');
  const today = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const events = [];
  for (const a of await all(c, `SELECT a.id,a.title,a.due_at,a.course_id,co.title AS course_title FROM assignments a JOIN courses co ON co.id=a.course_id WHERE a.course_id IN (${ph}) AND a.published=1 AND a.due_at IS NOT NULL AND substr(a.due_at,1,10)>=? ORDER BY a.due_at LIMIT 60`, ...courseIds, today))
    events.push({ at: a.due_at, kind: 'Assignment due', title: a.title, course_id: a.course_id, course: a.course_title });
  for (const h of await all(c, `SELECT ch.name,ch.starts_at,ch.ends_at,ch.course_id,co.title AS course_title,ch.venue FROM cohorts ch JOIN courses co ON co.id=ch.course_id WHERE ch.course_id IN (${ph}) AND ch.starts_at IS NOT NULL AND COALESCE(ch.ends_at,ch.starts_at)>=? ORDER BY ch.starts_at LIMIT 20`, ...courseIds, today))
    events.push({ at: h.starts_at, kind: 'Cohort starts', title: h.name + (h.venue ? ' · ' + h.venue : ''), course_id: h.course_id, course: h.course_title });
  events.sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return json({ events });
});

// ---------- file uploads (stored in D1, no R2) ----------
const FILE_TYPES = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', zip: 'application/zip', ino: 'text/plain', c: 'text/plain', py: 'text/plain' };
export const MAX_FILE_BYTES = 1300000;
add('POST', '/api/files', async (c) => {
  const g = need.user(c); if (g) return g;
  if (!c.school) return fail('Open your school page first.', 400);
  const d = await readBigBody(c.req);
  if (d.__toobig) return fail('That file is too large. The limit is 1.3 MB. For bigger files, upload to Google Drive or similar and paste the link.', 413);
  const name = clean(d.name, 160).replace(/[\\/\r\n"]/g, '_'), ext = (name.split('.').pop() || '').toLowerCase(), data = String(d.data || '');
  const kind = d.kind === 'submission' ? 'submission' : 'material';
  if (!name || !FILE_TYPES[ext]) return fail('That file type is not allowed. Use PDF, Word, PowerPoint, Excel, text, an image, a zip, or an Arduino/C/Python source file.');
  if (!/^[A-Za-z0-9+/=]+$/.test(data) || data.length < 4) return fail('The file could not be read.');
  const bytes = Math.floor(data.length * 3 / 4);
  if (bytes > MAX_FILE_BYTES) return fail('That file is too large. The limit is 1.3 MB. For bigger files, paste a link instead.', 413);
  if (kind === 'material' && !isManager(c) && c.access.role !== 'instructor') return fail('Only instructors and administrators can upload course materials.', 403);
  if (kind === 'submission' && c.access.role !== 'student') return fail('Only students upload submissions.', 403);
  const id = uid();
  await run(c, 'INSERT INTO files(id,school_id,user_id,kind,name,mime,size,data) VALUES(?,?,?,?,?,?,?,?)', id, c.school.id, c.user.id, kind, name, FILE_TYPES[ext], bytes, data);
  return json({ id, name, size: bytes }, 201);
});
add('GET', '/api/files/:id', async (c) => {
  const g = need.user(c); if (g) return g;
  const f = await first(c, 'SELECT * FROM files WHERE id=?', c.params.id);
  if (!f) return fail('File not found.', 404);
  let ok = c.user.role === 'owner' || f.user_id === c.user.id;
  if (!ok) {
    const m = await first(c, "SELECT school_role FROM school_memberships WHERE school_id=? AND user_id=? AND status='active'", f.school_id, c.user.id);
    if (m) ok = f.kind === 'material' || m.school_role === 'school_admin' || m.school_role === 'instructor';
  }
  if (!ok) return fail('File not found.', 404);
  const bin = atob(f.data), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, { headers: { 'content-type': f.mime, 'content-disposition': `attachment; filename="${f.name.replace(/[^A-Za-z0-9._ -]/g, '_')}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } });
});
