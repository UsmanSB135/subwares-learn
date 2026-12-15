import { makeDb, migrate, makeEnv, client, sent, ok, done } from './harness.mjs';
import { hashPassword } from '../src/lib.js';

const { db, DB } = makeDb();
migrate(db, 3);                                   // the schema that is deployed today
const oldHash = await hashPassword('oldpassword1');
db.prepare("INSERT INTO users(id,full_name,email,password_hash,role) VALUES('u-old','Old Student','old@x.com',?, 'student')").run(oldHash);
db.prepare("INSERT INTO school_memberships(id,school_id,user_id,school_role) VALUES('m-old','school-subwares','u-old','student')").run();
db.prepare("INSERT INTO enrollments(id,school_id,student_id,course_id,status) VALUES('e-old','school-subwares','u-old','course-subwares-foundations','approved')").run();
migrate(db, 99, 4);                                // now upgrade: 0004 + 0005 on top of existing data
const env = makeEnv(DB); const { call, login } = client(env);
const SW = 'subwares-solutions';

ok(db.prepare("SELECT COUNT(*) n FROM users WHERE email='old@x.com'").get().n === 1, 'existing users survive the upgrade');
ok(db.prepare("SELECT COUNT(*) n FROM enrollments WHERE id='e-old'").get().n === 1, 'existing enrolments survive the upgrade');
ok(db.prepare("SELECT COUNT(*) n FROM lessons WHERE course_id='course-subwares-foundations' AND week>=1").get().n >= 10, 'Beginner lessons seeded');
const wsum = (c) => db.prepare('SELECT ROUND(SUM(w),1) t FROM (SELECT weight w FROM assignments WHERE course_id=? UNION ALL SELECT weight FROM quizzes WHERE course_id=?)').get(c, c).t;
ok(wsum('course-subwares-foundations') === 100, 'Beginner assessment weights total 100');
ok(wsum('course-subwares-embedded') === 100, 'Advanced assessment weights total 100');
ok(db.prepare("SELECT prerequisite_course_id p FROM courses WHERE id='course-subwares-embedded'").get().p === 'course-subwares-foundations', 'Advanced requires Beginner');
migrate(db, 5, 5);                                // re-running 0005 must not break or duplicate
ok(db.prepare("SELECT COUNT(*) n FROM course_weeks WHERE course_id='course-subwares-embedded'").get().n === 10, 'Advanced has 10 weeks');

// ---- platform vs school ----
let r = await call('GET', '/api/platform/public'); ok(r.s === 200 && r.j.schools.some((s) => s.slug === SW), 'landing lists Subwares Solutions school');
r = await call('GET', '/api/courses'); ok(r.s === 400, 'school data needs a school link');
r = await call('GET', '/api/courses', { school: SW }); ok(r.s === 200 && r.j.courses.length >= 2, 'school link shows its courses');
r = await call('GET', '/api/courses', { school: 'nope' }); ok(r.s === 404, 'unknown school link refused');

// ---- owner setup ----
r = await call('POST', '/api/setup/owner', { body: { bootstrap_token: 'boot', full_name: 'Usman', email: 'owner@subwares.com', password: 'ownerpassword1' } }); ok(r.s === 201, 'owner setup');
r = await login('owner', 'owner@subwares.com', 'ownerpassword1'); ok(r.s === 200, 'owner signs in');

// ---- forgot / reset password ----
sent.length = 0;
r = await call('POST', '/api/auth/forgot', { body: { email: 'nobody@x.com' } }); ok(r.s === 200 && sent.length === 0, 'unknown email: same answer, nothing sent');
const same = r.j.message;
r = await call('POST', '/api/auth/forgot', { body: { email: 'old@x.com' }, school: SW }); ok(r.s === 200 && r.j.message === same, 'known email: identical answer');
ok(sent.length === 1 && sent[0].from.includes('no-reply@subwares.com') && sent[0].to[0] === 'old@x.com', 'reset mail goes out from no-reply@subwares.com');
const tok = /#reset=([\w-]+)/.exec(sent[0].html)[1];
ok(sent[0].html.includes('/s/' + SW + '#reset='), 'reset link returns to the school page');
r = await login('old', 'old@x.com', 'oldpassword1'); ok(r.s === 200, 'old password works before reset');
r = await call('POST', '/api/auth/reset', { body: { token: 'garbage', password: 'newpassword12' } }); ok(r.s === 400, 'bad token refused');
r = await call('POST', '/api/auth/reset', { body: { token: tok, password: 'short' } }); ok(r.s === 400, 'short password refused');
r = await call('POST', '/api/auth/reset', { body: { token: tok, password: 'newpassword12' } }); ok(r.s === 200, 'reset works');
r = await call('POST', '/api/auth/reset', { body: { token: tok, password: 'another-pass1' } }); ok(r.s === 400, 'reset link works only once');
r = await call('GET', '/api/auth/me', { as: 'old' }); ok(r.j.user === null, 'reset signs out other devices');
r = await login('old', 'old@x.com', 'oldpassword1'); ok(r.s === 401, 'old password no longer works');
r = await login('old', 'old@x.com', 'newpassword12'); ok(r.s === 200, 'new password works');
for (let i = 0; i < 3; i++) await call('POST', '/api/auth/forgot', { body: { email: 'old@x.com' }, ip: '7.7.7.7' });
r = await call('POST', '/api/auth/forgot', { body: { email: 'old@x.com' }, ip: '7.7.7.7' }); ok(r.s === 429, 'reset requests are rate limited');

// ---- a new school applies ----
sent.length = 0;
r = await call('POST', '/api/schools/apply', { body: { school_name: 'Green Hill College', admin_name: 'Mrs Green', email: 'g@gh.edu', password: 'greenpassword1' } });
ok(r.s === 201 && r.j.slug === 'green-hill-college', 'school applies and gets its own link');
ok(sent.some((m) => m.to[0] === 'owner@subwares.com'), 'owner is emailed about the application');
const GH = r.j.slug;
r = await call('GET', '/api/config', { school: GH }); ok(r.s === 403, 'pending school is closed to visitors');
await login('gh', 'g@gh.edu', 'greenpassword1');
r = await call('GET', '/api/config', { school: GH, as: 'gh' }); ok(r.s === 200, 'pending school admin can still open it');
r = await call('PATCH', '/api/platform/schools/x', { body: { status: 'active' }, as: 'gh' }); ok(r.s === 403, 'school admin is not platform owner');
r = await call('GET', '/api/platform/schools', { as: 'owner' }); const ghId = r.j.schools.find((s) => s.slug === GH).id; ok(r.j.schools.find((s) => s.slug === GH).status === 'pending' && r.j.schools[0].status === 'pending', 'owner sees the pending application first');
sent.length = 0;
r = await call('PATCH', '/api/platform/schools/' + ghId, { body: { status: 'active' }, as: 'owner' }); ok(r.s === 200 && sent.some((m) => m.to[0] === 'g@gh.edu'), 'approval emails the school admin');
r = await call('GET', '/api/config', { school: GH }); ok(r.s === 200, 'approved school is open');
r = await call('GET', '/api/platform/overview', { as: 'owner' }); ok(r.j.schools.active === 2 && r.j.users >= 3, 'owner overview counts', r.j);
r = await call('GET', '/api/platform/schools/' + ghId, { as: 'owner' }); ok(r.j.admins.length === 1, 'owner school detail');

// ---- Subwares Solutions school: owner runs it ----
r = await call('POST', '/api/auth/register', { body: { full_name: 'Ada Student', email: 'ada@x.com', password: 'adapassword12' }, school: SW }); ok(r.s === 201, 'student registers on school link');
ok(sent.some((m) => m.to[0] === 'ada@x.com'), 'welcome email sent');
r = await call('POST', '/api/auth/register', { body: { full_name: 'Bako', email: 'bako@x.com', password: 'bakopassword12', role: 'instructor', qualifications: 'BEng' }, school: SW }); ok(r.s === 201, 'instructor applies');
r = await call('GET', '/api/dashboard', { school: SW, as: 'owner' }); const app = r.j.applications[0].id;
r = await call('PATCH', '/api/admin/instructor-applications/' + app, { body: { status: 'approved' }, school: SW, as: 'owner' }); ok(r.s === 200, 'instructor approved');
await login('ada', 'ada@x.com', 'adapassword12'); await login('bako', 'bako@x.com', 'bakopassword12');
r = await call('GET', '/api/dashboard', { school: SW, as: 'owner' }); const bakoId = r.j.instructors[0].id;
const F = 'course-subwares-foundations', E = 'course-subwares-embedded';
r = await call('POST', '/api/admin/assign-instructor', { body: { course_id: F, instructor_id: bakoId }, school: SW, as: 'owner' }); ok(r.s === 201, 'instructor assigned to Beginner');
await call('POST', '/api/admin/assign-instructor', { body: { course_id: E, instructor_id: bakoId }, school: SW, as: 'owner' });

// ---- cohort, enrolment, prerequisites ----
r = await call('POST', `/api/courses/${F}/cohorts`, { body: { name: 'Beginner Cohort 001', capacity: 1, starts_at: '2027-01-12', venue: 'Lab 1' }, school: SW, as: 'owner' }); ok(r.s === 201, 'cohort created'); const coh = r.j.id;
r = await call('POST', '/api/enrollments', { body: { course_id: F }, school: SW, as: 'ada' }); ok(r.s === 201, 'student applies to Beginner');
r = await call('POST', '/api/enrollments', { body: { course_id: E }, school: SW, as: 'ada' }); ok(r.s === 409 && r.j.need_note, 'Advanced asks for Beginner or an equivalent qualification');
r = await call('POST', '/api/enrollments', { body: { course_id: E, note: 'Diploma in electronics 2022' }, school: SW, as: 'ada' }); ok(r.s === 201, 'equivalent qualification note lets the application through');
r = await call('GET', '/api/admin/enrollments?status=pending', { school: SW, as: 'owner' }); const enAda = r.j.enrollments.find((e) => e.course_id === F), enAdv = r.j.enrollments.find((e) => e.course_id === E);
ok(enAdv.prereq_met === 0 && /EQUIVALENT/.test(enAdv.note), 'administrator sees the prerequisite is not met');
sent.length = 0;
r = await call('PATCH', '/api/admin/enrollments/' + enAda.id, { body: { status: 'approved', cohort_id: coh }, school: SW, as: 'owner' }); ok(r.s === 200 && sent.some((m) => m.to[0] === 'ada@x.com'), 'approval places the student in the cohort and emails');
await call('PATCH', '/api/admin/enrollments/' + enAdv.id, { body: { status: 'approved' }, school: SW, as: 'owner' });
await call('POST', '/api/auth/register', { body: { full_name: 'Chi', email: 'chi@x.com', password: 'chipassword123' }, school: SW }); await login('chi', 'chi@x.com', 'chipassword123');
await call('POST', '/api/enrollments', { body: { course_id: F }, school: SW, as: 'chi' });
r = await call('GET', '/api/admin/enrollments?status=pending', { school: SW, as: 'owner' });
r = await call('PATCH', '/api/admin/enrollments/' + r.j.enrollments[0].id, { body: { status: 'approved', cohort_id: coh }, school: SW, as: 'owner' }); ok(r.s === 409, 'full cohort refuses a second student');

// ---- the classroom ----
r = await call('GET', `/api/courses/${F}/view`, { school: SW, as: 'ada' }); ok(r.s === 200 && r.j.role === 'student' && r.j.weeks.length === 4, 'student opens Beginner (4 weeks)');
ok(r.j.weeks[0].lessons.length >= 4 && r.j.weeks[3].assignments.length === 2 && r.j.weeks[3].quizzes.length === 1, 'weeks hold lessons, assignments and the knowledge check');
ok(r.j.weeks[3].quizzes[0].mine === null && !JSON.stringify(r.j).includes('"correct"'), 'quiz answers are not sent to students');
const lesson = r.j.weeks[0].lessons[0].id, a1 = r.j.weeks[3].assignments[0], a2 = r.j.weeks[3].assignments[1], quiz = r.j.weeks[3].quizzes[0].id;
ok(a1.rubric.length === 4 && a1.max_score === 40, 'rubric attached to assignment');
r = await call('GET', `/api/courses/${E}/view`, { school: SW, as: 'chi' }); ok(r.j.role === null, 'non-enrolled student sees only the course summary');
r = await call('POST', `/api/lessons/${lesson}/complete`, { body: {}, school: SW, as: 'ada' }); ok(r.s === 200, 'lesson marked done');
r = await call('GET', `/api/courses/${F}/view`, { school: SW, as: 'ada' }); ok(r.j.progress.done === 1 && r.j.progress.percent > 0, 'progress counts');
const fileB64 = Buffer.from('%PDF-1.4 hello').toString('base64');
r = await call('POST', '/api/files', { body: { name: 'Beginner_Ada_Components.pdf', data: fileB64, kind: 'submission' }, school: SW, as: 'ada' }); ok(r.s === 201, 'student uploads a PDF'); const fid = r.j.id;
r = await call('POST', '/api/files', { body: { name: 'x.exe', data: fileB64, kind: 'submission' }, school: SW, as: 'ada' }); ok(r.s === 400, 'dangerous file types refused');
r = await call('POST', '/api/files', { body: { name: 'big.pdf', data: 'A'.repeat(1900000), kind: 'submission' }, school: SW, as: 'ada' }); ok(r.s === 413 || r.s === 400, 'oversize file refused');
r = await call('POST', '/api/submissions', { body: { assignment_id: a1.id, response_text: 'My sheet', file_id: fid }, school: SW, as: 'ada' }); ok(r.s === 201, 'student submits assignment 1');
r = await call('POST', '/api/submissions', { body: { assignment_id: a1.id, response_text: 'again' }, school: SW, as: 'ada' }); ok(r.s === 409, 'cannot resubmit unless returned');
r = await call('GET', '/api/files/' + fid, { as: 'ada' }); ok(r.s === 200 && r.raw.headers.get('content-disposition').includes('attachment'), 'owner can download own file');
r = await call('GET', '/api/files/' + fid, { as: 'bako' }); ok(r.s === 200, 'instructor can download a submission');
r = await call('GET', '/api/files/' + fid, { as: 'gh' }); ok(r.s === 404, 'other school admin cannot download it');
r = await call('GET', '/api/files/' + fid, { as: 'chi' }); ok(r.s === 404, 'classmate cannot download it');
r = await call('GET', `/api/assignments/${a1.id}/submissions`, { school: SW, as: 'bako' }); const sub = r.j.submissions[0]; ok(sub.file_name === 'Beginner_Ada_Components.pdf' && !r.j.missing.some((m) => m.email === 'ada@x.com'), 'instructor sees the submission and file');
r = await call('GET', `/api/assignments/${a1.id}/submissions`, { school: SW, as: 'ada' }); ok(r.s === 404, 'student cannot list submissions');
sent.length = 0;
r = await call('PATCH', '/api/submissions/' + sub.id, { body: { decision: 'return', feedback: 'Add symbols' }, school: SW, as: 'bako' }); ok(r.s === 200, 'instructor returns for resubmission');
r = await call('POST', '/api/submissions', { body: { assignment_id: a1.id, response_text: 'Better sheet' }, school: SW, as: 'ada' }); ok(r.s === 201, 'student resubmits after return');
r = await call('PATCH', '/api/submissions/' + sub.id, { body: { rubric_scores: [12, 16, 8, 4], feedback: 'Great' }, school: SW, as: 'bako' }); ok(r.s === 200, 'rubric grading');
r = await call('GET', `/api/courses/${F}/view`, { school: SW, as: 'ada' }); ok(r.j.weeks[3].assignments[0].mine.score === 40, 'rubric total becomes the score');
r = await call('PATCH', '/api/submissions/' + sub.id, { body: { rubric_scores: [99, 99, 99, 99] }, school: SW, as: 'bako' }); ok(r.j.message && (await call('GET', `/api/courses/${F}/view`, { school: SW, as: 'ada' })).j.weeks[3].assignments[0].mine.score === 40, 'rubric scores are capped at each criterion maximum');
r = await call('POST', '/api/submissions', { body: { assignment_id: a2.id, response_text: 'code' }, school: SW, as: 'ada' });
r = await call('GET', `/api/assignments/${a2.id}/submissions`, { school: SW, as: 'bako' });
await call('PATCH', '/api/submissions/' + r.j.submissions[0].id, { body: { rubric_scores: [12, 12, 12, 4] }, school: SW, as: 'bako' });
// quiz
r = await call('GET', '/api/quizzes/' + quiz, { school: SW, as: 'ada' }); ok(r.j.questions.length === 10 && r.j.questions.every((q) => q.correct === undefined), 'student quiz hides answers');
r = await call('GET', '/api/quizzes/' + quiz, { school: SW, as: 'bako' }); const answers = Object.fromEntries(r.j.questions.map((q) => [q.id, q.correct]));
const wrong = { ...answers }; wrong[Object.keys(wrong)[0]] = (answers[Object.keys(wrong)[0]] + 1) % 2;
r = await call('POST', `/api/quizzes/${quiz}/attempt`, { body: { answers: wrong }, school: SW, as: 'ada' }); ok(r.s === 201 && r.j.score === 9 && r.j.max_score === 10, 'quiz is marked automatically (9/10)');
r = await call('POST', `/api/quizzes/${quiz}/attempt`, { body: { answers }, school: SW, as: 'ada' }); ok(r.s === 409, 'one attempt only');
r = await call('DELETE', `/api/quizzes/${quiz}/attempts/${(await call('GET', '/api/quizzes/' + quiz, { school: SW, as: 'bako' })).j.attempts[0].student_id}`, { school: SW, as: 'bako' }); ok(r.s === 200, 'instructor resets the attempt');
r = await call('POST', `/api/quizzes/${quiz}/attempt`, { body: { answers }, school: SW, as: 'ada' }); ok(r.j.score === 10, 'second try after reset: 10/10');
// grades and certificate
r = await call('GET', `/api/courses/${F}/gradebook`, { school: SW, as: 'bako' }); const row = r.j.rows.find((x) => x.email === 'ada@x.com');
ok(row.final === 100 && row.complete && row.passed, 'gradebook: weighted final 100%, passed', row);
r = await call('GET', `/api/courses/${F}/gradebook`, { school: SW, as: 'ada' }); ok(r.s === 404, 'students cannot open the gradebook');
r = await call('POST', '/api/certificates', { body: { course_id: F, student_id: row.id }, school: SW, as: 'bako' }); ok(r.s === 403, 'instructor cannot issue certificates');
sent.length = 0;
r = await call('POST', '/api/certificates', { body: { course_id: F, student_id: row.id }, school: SW, as: 'owner' }); ok(r.s === 201 && /^SW-\d{4}-/.test(r.j.certificate_number), 'owner issues certificate'); const certId = r.j.id;
ok(sent.some((m) => m.to[0] === 'ada@x.com'), 'student emailed about certificate');
r = await call('POST', '/api/certificates', { body: { course_id: F, student_id: row.id }, school: SW, as: 'owner' }); ok(r.s === 409, 'no duplicate certificate without reissue');
r = await call('POST', '/api/certificates', { body: { course_id: F, student_id: row.id, reissue: true }, school: SW, as: 'owner' }); ok(r.s === 201, 'reissue works');
r = await call('GET', '/api/me/certificates', { as: 'ada' }); ok(r.j.certificates.length === 2 && r.j.certificates.filter((c) => c.status === 'issued').length === 1, 'old certificate revoked on reissue');
const code = r.j.certificates.find((c) => c.status === 'issued').verification_code;
r = await call('GET', '/api/certificates/verify?code=' + code); ok(r.j.valid === true, 'public certificate verification');
r = await call('PATCH', '/api/certificates/' + certId, { body: { status: 'revoked' }, school: SW, as: 'owner' });
r = await call('GET', '/api/certificates/verify?code=' + code); ok(r.s === 200, 'verification still answers');
// prerequisite now met for Advanced
await call('POST', '/api/enrollments', { body: { course_id: E }, school: SW, as: 'chi' });
// forum
r = await call('POST', '/api/forum', { body: { course_id: F, week: 1, title: 'Question on resistors', body: 'What is a pull-up?' }, school: SW, as: 'ada' }); ok(r.s === 201, 'student starts discussion'); const th = r.j.id;
r = await call('POST', '/api/forum', { body: { course_id: F, parent_id: th, body: 'See week 3' }, school: SW, as: 'bako' }); ok(r.s === 201, 'instructor replies');
r = await call('GET', `/api/courses/${F}/forum?thread=${th}`, { school: SW, as: 'ada' }); ok(r.j.replies.length === 1, 'thread shows replies');
r = await call('POST', '/api/forum', { body: { course_id: F, week: 1, title: 'x', body: 'y' }, school: SW, as: 'chi' }); ok(r.s === 404, 'non-enrolled student cannot post');
r = await call('GET', '/api/notifications', { as: 'ada' }); ok(r.j.notifications.length >= 4 && r.j.unread >= 4, 'in-app notifications collected');
// attendance
r = await call('POST', `/api/cohorts/${coh}/attendance`, { body: { date: '2027-01-12', marks: [{ student_id: row.id, status: 'present' }] }, school: SW, as: 'bako' }); ok(r.s === 200, 'instructor marks attendance');
r = await call('GET', `/api/cohorts/${coh}/attendance?date=2027-01-12`, { school: SW, as: 'bako' }); ok(r.j.students[0].status === 'present' && r.j.students[0].present === 1, 'attendance summary');
r = await call('GET', `/api/cohorts/${coh}/attendance`, { school: SW, as: 'ada' }); ok(r.s === 404, 'student cannot open the register');
r = await call('GET', `/api/courses/${F}/view`, { school: SW, as: 'ada' }); ok(r.j.attendance.present === 1 && r.j.cohort.name === 'Beginner Cohort 001', 'student sees cohort and attendance');
// calendar, reports
r = await call('GET', '/api/me/calendar', { school: SW, as: 'ada' }); ok(r.s === 200 && r.j.events.some((e) => e.kind === 'Cohort starts'), 'calendar lists cohort start');
r = await call('GET', '/api/reports/summary', { school: SW, as: 'owner' }); ok(r.j.courses.find((c) => c.id === F).certificates === 1 && r.j.instructors.length === 1, 'reports');
r = await call('GET', '/api/reports/summary', { school: SW, as: 'ada' }); ok(r.s === 403, 'reports are for administrators');
// course editing
r = await call('PUT', `/api/courses/${F}/weeks/2`, { body: { title: 'Week two', overview: 'New text' }, school: SW, as: 'bako' }); ok(r.s === 200, 'instructor edits a week');
r = await call('POST', '/api/lessons', { body: { course_id: F, title: 'Extra reading', week: 2, kind: 'link', resource_url: 'https://example.com', published: true }, school: SW, as: 'bako' }); ok(r.s === 201, 'instructor adds a lesson to week 2');
r = await call('POST', '/api/quizzes', { body: { course_id: F, week: 2, title: 'Mini', weight: 0, published: true, questions: [{ text: '1+1?', options: ['1', '2'], correct: 1 }] }, school: SW, as: 'bako' }); ok(r.s === 201, 'instructor builds a quiz');
r = await call('PATCH', `/api/courses/${F}/details`, { body: { pass_mark: 60 }, school: SW, as: 'bako' }); ok(r.s === 403, 'only administrators edit course settings');
r = await call('PATCH', `/api/courses/${F}/details`, { body: { pass_mark: 60, outcomes: 'x' }, school: SW, as: 'owner' }); ok(r.s === 200, 'administrator edits course settings');
// people management
sent.length = 0;
r = await call('POST', '/api/school/people/import', { body: { rows: [{ name: 'Dee', email: 'dee@x.com', role: 'student' }, { name: '', email: 'bad' }] }, school: SW, as: 'owner' }); ok(r.j.results[0].ok && !r.j.results[1].ok, 'CSV import adds people, reports bad rows');
const inv = sent.find((m) => m.to[0] === 'dee@x.com'); ok(inv && /#reset=/.test(inv.html), 'imported person gets an email to set their password');
r = await call('GET', '/api/school/people', { school: SW, as: 'owner' }); ok(r.j.people.length >= 5, 'people list');
r = await call('PATCH', '/api/school', { body: { name: 'Subwares Solutions', brand_color: '#123456' }, school: SW, as: 'owner' }); ok(r.s === 200, 'school settings');
r = await call('PUT', '/api/school/pages/faq', { body: { title: 'FAQ', body: 'Questions' }, school: SW, as: 'owner' }); r = await call('GET', '/api/config', { school: SW }); ok(r.j.pages.faq && r.j.pages.about, 'owner edits site pages (new FAQ page added)');
// isolation
r = await call('GET', `/api/courses/${F}/view`, { school: GH, as: 'gh' }); ok(r.s === 404, 'another school cannot open Subwares courses');
r = await call('GET', `/api/courses/${F}/gradebook`, { school: GH, as: 'gh' }); ok(r.s === 404, 'another school cannot open Subwares gradebook');
r = await call('POST', '/api/certificates', { body: { course_id: F, student_id: row.id }, school: GH, as: 'gh' }); ok(r.s === 400 || r.s === 404, 'another school cannot issue Subwares certificates');
// suspended school
await call('PATCH', '/api/platform/schools/' + ghId, { body: { status: 'suspended' }, as: 'owner' }); r = await call('GET', '/api/config', { school: GH }); ok(r.s === 403, 'suspended school is closed');
// password change
r = await call('POST', '/api/auth/password', { body: { current: 'wrong', password: 'brandnewpass1' }, as: 'ada' }); ok(r.s === 403, 'change password needs current password');
r = await call('POST', '/api/auth/password', { body: { current: 'adapassword12', password: 'brandnewpass1' }, as: 'ada' }); ok(r.s === 200, 'change password');
done();
