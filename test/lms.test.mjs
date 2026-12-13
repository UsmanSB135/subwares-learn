import { DatabaseSync } from 'node:sqlite';
import { handle } from '../src/worker.js'; import { ensureSchema } from '../src/db.js';
import { device, rpId, origin } from './device.mjs';
const db = new DatabaseSync(':memory:'); const nz = a => a.map(x => x === undefined ? null : x);
const mk = (st, a) => ({ first: async () => st.get(...a) || null, all: async () => ({ results: st.all(...a) }), run: async () => { const r = st.run(...a); return { meta: { changes: r.changes } }; } });
const DB = { prepare(sql) { const st = db.prepare(sql); return Object.assign(mk(st, []), { bind(...a) { return mk(st, nz(a)); } }); } };
const env = { DB, JWT_SECRET: 't', RP_ID: rpId, SETUP_CODE: 'go' }; await ensureSchema(env);
let fail = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x ? ' ' + JSON.stringify(x).slice(0, 250) : '')); if (!c) fail++; };
const call = async (path, body, tok, method = 'POST') => { const r = await handle(new Request(origin + '/api/' + path, { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': '9.9.' + Math.floor(Math.random() * 250) + '.1', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) }), env); return { s: r.status, j: await r.json() }; };
const get = (p, t) => call(p, null, t, 'GET');
const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
async function signIn(code, idf, pw, dev) {
  let r = await call('auth/login', { school: code, identifier: idf, password: pw }); if (r.j.step === 'enrol') { const pre = r.j.token; const o = await call('passkey/register/options', {}, pre); r = await call('passkey/register', { response: await dev.create(o.j.challenge), photo }, pre); return r.j.token; }
  if (r.j.step === 'verify') { const pre = r.j.token; const o = await call('passkey/verify/options', {}, pre); r = await call('passkey/verify', { id: o.j.allowCredentials[0].id, response: await dev.get(o.j.challenge) }, pre); return r.j.token; } return r.j.token;
}
// owner
let r = await call('owner/setup', { code: 'bad', email: 'o@s.com', password: 'password1' }); ok(r.s === 403, 'owner setup needs code');
r = await call('owner/setup', { code: 'go', email: 'o@s.com', password: 'password1' }); ok(r.j.token, 'owner created'); const owner = r.j.token;
r = await call('school/signup', { schoolName: 'Lagos Poly', adminName: 'Dr A', email: 'a@lp.edu', password: 'password1' }); const code = r.j.code;
r = await call('school/signup', { schoolName: 'Other Poly', adminName: 'Z', email: 'z@o.edu', password: 'password1' }); const code2 = r.j.code;
r = await get('owner/schools', owner); ok(r.j.schools.length === 2, 'owner sees both schools'); for (const s of r.j.schools) await call('owner/school', { id: s.id, status: 'active' }, owner);
r = await call('owner/school', { id: 'x', status: 'active' }, 'junk'); ok(r.s === 401, 'owner pages need owner login');
const dA = await device('ec'); const admin = await signIn(code, 'a@lp.edu', 'password1', dA);
r = await get('owner/schools', admin); ok(r.s === 403, 'school admin is not owner');
// people
r = await call('admin/users', { users: [{ name: 'Mr Bako', email: 'bako@lp.edu', role: 'lecturer', password: 'lecturer123' }, { name: 'Ada', reg_no: 'ND/1', password: 'student111' }, { name: 'Bayo', reg_no: 'ND/2', password: 'student222' }, { name: 'Chi', reg_no: 'ND/3', password: 'student333' }] }, admin); ok(r.j.results.every(x => !x.error), 'people added');
const dL = await device('ec'), dS1 = await device('ec'), dS2 = await device('rsa');
const lect = await signIn(code, 'bako@lp.edu', 'lecturer123', dL), s1 = await signIn(code, 'nd/1', 'student111', dS1), s2 = await signIn(code, 'nd/2', 'student222', dS2);
// academics
await call('acad/dept', { name: 'Computer Science' }, admin); await call('acad/semester', { name: '2025/26 First', current: true }, admin);
r = await get('academics', admin); const dept = r.j.depts[0].id, sem = r.j.semesters[0].id;
await call('acad/programme', { dept_id: dept, name: 'ND Computer Science', levels: 'ND1,ND2' }, admin); r = await get('academics', admin); const prog = r.j.programmes[0].id;
const people = (await get('admin/users', admin)).j.users; const idOf = n => people.find(x => x.name === n).id;
for (const n of ['Ada', 'Bayo', 'Chi']) await call('acad/profile', { id: idOf(n), programme_id: prog, level: 'ND1' }, admin);
r = await call('acad/course', { code: 'COM111', title: 'Intro to Computing', units: 3, dept_id: dept, level: 'ND1', semester_id: sem }, admin); ok(r.j.ok, 'course created');
r = await call('acad/course', { code: 'COM111', title: 'Dup', semester_id: sem }, admin); ok(r.s === 400, 'duplicate course code refused');
await call('acad/course', { code: 'MTH111', title: 'Maths', units: 2, dept_id: dept, level: 'ND1', semester_id: sem }, admin);
r = await get('academics', admin); const cCom = r.j.courses.find(c => c.code === 'COM111').id, cMth = r.j.courses.find(c => c.code === 'MTH111').id;
r = await call('acad/course', { code: 'X', title: 'x' }, lect); ok(r.s === 403, 'lecturer cannot create courses');
await call('acad/lecturer', { course_id: cCom, user_id: idOf('Mr Bako') }, admin);
r = await call('acad/enrol', { course_id: cCom, programme_id: prog, level: 'ND1' }, admin); ok(r.j.enrolled === 3, 'enrol whole programme level');
r = await call('acad/enrol', { course_id: cMth, reg_nos: 'nd/1, ND/2 nd/99' }, admin); ok(r.j.enrolled === 2 && r.j.notFound[0] === 'nd/99', 'enrol by reg numbers, unknown reported');
r = await get('courses', lect); ok(r.j.courses.length === 1, 'lecturer sees only own course'); r = await get('courses', s1); ok(r.j.courses.length === 2, 'student sees enrolled courses');
// teaching
r = await call('lesson', { course_id: cCom, title: 'Week 1', body: 'Hello **world**', link: 'https://youtu.be/x' }, lect); ok(r.j.ok, 'lecturer posts lesson');
r = await call('lesson', { course_id: cMth, title: 'Nope' }, lect); ok(r.s === 403, 'lecturer cannot post to a course they do not teach');
r = await call('lesson', { course_id: cCom, title: 'Nope' }, s1); ok(r.s === 403, 'student cannot post lessons');
r = await call('lesson', { course_id: cCom, title: 'js', link: 'javascript:alert(1)' }, lect); r = await get('course?id=' + cCom, s1); ok(r.j.lessons.length === 2 && !r.j.lessons.some(l => /javascript/.test(l.link)), 'unsafe links dropped');
r = await call('assign', { course_id: cCom, title: 'HW1', body: 'Do it', max: 10, due: new Date(Date.now() + 86400000).toISOString() }, lect); r = await get('course?id=' + cCom, s1); const aid = r.j.assigns[0].id;
r = await call('assign/submit', { assign_id: aid, text: 'my answer' }, s1); ok(r.j.ok, 'student submits'); r = await call('assign/submit', { assign_id: aid, text: 'edited' }, s1); ok(r.j.ok, 'student can resubmit before marking');
r = await call('assign/submit', { assign_id: aid, text: 'x' }, lect); ok(r.s === 403, 'lecturer cannot submit');
r = await get('assign/subs?id=' + aid, s1); ok(r.s === 403, 'student cannot see submissions'); r = await get('assign/subs?id=' + aid, lect); ok(r.j.subs.length === 1 && r.j.subs[0].text === 'edited', 'lecturer sees submission');
r = await call('assign/grade', { sub_id: r.j.subs[0].id, score: 99, feedback: 'good' }, lect); r = await get('course?id=' + cCom, s1); ok(r.j.assigns[0].mine.score === 10 && r.j.assigns[0].mine.feedback === 'good', 'score capped at max, feedback visible');
r = await call('assign/submit', { assign_id: aid, text: 'late edit' }, s1); ok(r.s === 400, 'cannot change after marking');
// quiz
r = await call('quiz', { course_id: cCom, title: 'Test 1', minutes: 10, questions: [{ text: '2+2?', opts: ['3', '4'], ans: 1, marks: 2 }, { text: 'Capital of Nigeria?', opts: ['Lagos', 'Abuja'], ans: 1, marks: 3 }] }, lect); const qz = r.j.id; ok(qz, 'quiz built');
r = await call('quiz', { course_id: cCom, title: 'Bad', questions: [{ text: 'q', opts: ['a'], ans: 0 }] }, lect); ok(r.s === 400, 'bad question refused');
r = await call('quiz/start', { id: qz }, s1); ok(r.s === 400, 'closed quiz cannot start'); await call('quiz/open', { id: qz }, lect);
r = await call('quiz/start', { id: qz }, s1); ok(r.j.questions.length === 2 && !JSON.stringify(r.j).includes('"ans"'), 'quiz starts, answers not sent'); const qs = r.j.questions;
r = await call('quiz/submit', { id: qz, answers: { [qs[0].id]: 1, [qs[1].id]: 0 } }, s1); ok(r.j.score === 2 && r.j.total === 5, 'auto-marked'); r = await call('quiz/start', { id: qz }, s1); ok(r.s === 400, 'one attempt only');
await call('quiz/start', { id: qz }, s2); db.exec("UPDATE attempts SET started=started-3600000 WHERE user_id='" + idOf('Bayo') + "'"); r = await call('quiz/submit', { id: qz, answers: { [qs[0].id]: 1, [qs[1].id]: 1 } }, s2); ok(r.j.late && r.j.score === 0, 'late submission scores zero (server timer)');
r = await get('quiz/results?id=' + qz, lect); ok(r.j.rows.length === 2, 'lecturer sees quiz results');
// results and GPA
const roster = (await get('course?id=' + cCom, lect)).j.roster; ok(roster.length === 3, 'roster');
await call('scores', { course_id: cCom, rows: [{ user_id: idOf('Ada'), ca: 25, exam: 55 }, { user_id: idOf('Bayo'), ca: 10, exam: 20 }, { user_id: 'zz', ca: 1, exam: 1 }] }, lect);
await call('scores', { course_id: cMth, rows: [{ user_id: idOf('Ada'), ca: 20, exam: 40 }] }, lect); 
r = await get('results', s1); ok(r.j.semesters.length === 0, 'unreleased results hidden');
r = await call('scores', { course_id: cMth, rows: [{ user_id: idOf('Ada'), ca: 20, exam: 40 }] }, admin); await call('acad/release', { course_id: cCom }, admin); await call('acad/release', { course_id: cMth }, admin);
r = await get('results', s1); const sm = r.j.semesters[0]; ok(sm.courses.find(c => c.code === 'COM111').grade === 'A' && sm.courses.find(c => c.code === 'MTH111').grade === 'BC', 'grades A (80) and BC (60)', sm.courses);
ok(r.j.cgpa === Math.round((3 * 4 + 2 * 3) / 5 * 100) / 100, 'CGPA = weighted by units', r.j);
r = await get('results', s2); ok(r.j.semesters[0].courses.length === 1 && r.j.semesters[0].courses[0].grade === 'F', 'other student sees only own results (F for 30)');
r = await call('scores', { course_id: cCom, rows: [{ user_id: idOf('Ada'), ca: 0, exam: 0 }] }, lect); r = await get('results', s1); ok(r.j.semesters[0].courses.find(c => c.code === 'COM111').total === 80, 'lecturer cannot change released scores');
r = await get('transcript?id=' + idOf('Ada'), admin); ok(r.j.student.reg_no === 'ND/1' && r.j.cgpa > 0, 'admin transcript'); r = await get('transcript?id=' + idOf('Ada'), s1); ok(r.s === 403, 'student cannot pull transcripts');
// attendance
r = await call('att/open', { course_id: cCom, title: 'Week 1 class', minutes: 30 }, lect); const sess = r.j.id;
r = await call('att/options', { session_id: sess }, s1); const ch = r.j.challenge, cid = r.j.allowCredentials[0].id;
r = await call('att/checkin', { session_id: sess, id: cid, response: await dS1.get(ch) }, s1); ok(r.j.ok, 'check-in with own fingerprint/face');
r = await call('att/options', { session_id: sess }, s2); const ch2 = r.j.challenge; r = await call('att/checkin', { session_id: sess, id: r.j.allowCredentials[0].id, response: await dS1.get(ch2, origin, 0x05, 50) }, s2); ok(r.s === 401, "cannot check in using a friend's phone");
r = await call('att/options', { session_id: sess }, s2); r = await call('att/checkin', { session_id: sess, id: r.j.allowCredentials[0].id, response: await dS2.get(r.j.challenge, origin, 0x01) }, s2); ok(r.s === 401, 'no unlock, no attendance');
r = await get('att/report?id=' + sess, lect); ok(r.j.rows.filter(x => x.at).length === 1 && r.j.rows.length === 3, 'attendance report shows 1 of 3 present');
r = await get(`att/photo?session=${sess}&user=${idOf('Ada')}`, lect); ok(r.j.photo, 'lecturer verifies the present student photo');
db.exec('UPDATE att_sessions SET closes=1'); r = await call('att/options', { session_id: sess }, s1); ok(r.s === 400, 'closed session refuses check-in');
// notices, tickets, isolation
r = await call('notice', { title: 'Welcome', body: 'Hi' }, admin); ok(r.j.ok, 'admin school notice'); r = await call('notice', { course_id: cCom, title: 'Quiz Friday' }, lect); r = await call('notice', { title: 'x' }, lect); ok(r.s === 400, 'lecturer must pick a course');
r = await get('notices', s1); ok(r.j.notices.length === 2, 'student sees school + course notices'); r = await get('notices', s2); ok(r.j.notices.length === 2, 'notices reach other enrolled student');
r = await call('ticket', { subject: 'Help', body: 'Need help' }, admin); r = await get('owner/tickets', owner); ok(r.j.tickets.length === 1, 'ticket reaches owner'); await call('owner/ticket', { id: r.j.tickets[0].id, reply: 'On it' }, owner); r = await get('tickets', admin); ok(r.j.tickets[0].reply === 'On it', 'owner reply visible to school');
const admin2 = await signIn(code2, 'z@o.edu', 'password1', await device('ec')); r = await get('academics', admin2); ok(r.j.courses.length === 0, 'other school sees none of our data');
r = await get('course?id=' + cCom, admin2); ok(r.s === 404, 'other school cannot open our course'); r = await call('acad/enrol', { course_id: cCom, reg_nos: 'nd/1' }, admin2); ok(r.s === 404, 'other school cannot enrol into our course');
r = await call('admin/settings', { grading: [[50, 'P', 1]] }, admin); ok(r.s === 400, 'grading scale needs a zero row'); r = await call('admin/settings', { requireBiometric: false }, admin); ok(r.j.ok, 'school can relax the biometric rule');
r = await call('me/password', { current: 'student111', password: 'newpass999' }, s1); ok(r.j.ok, 'student changes password');
console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0);
