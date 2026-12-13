import { DatabaseSync } from 'node:sqlite'; import http from 'node:http'; import fs from 'node:fs';
import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('/opt/npm-tools/node_modules/playwright');
import worker from '../src/worker.js';
const db = new DatabaseSync(':memory:'); const nz = a => a.map(x => x === undefined ? null : x);
const mk = (st, a) => ({ first: async () => st.get(...a) || null, all: async () => ({ results: st.all(...a) }), run: async () => { const r = st.run(...a); return { meta: { changes: r.changes } }; } });
const DB = { prepare(sql) { const st = db.prepare(sql); return Object.assign(mk(st, []), { bind(...a) { return mk(st, nz(a)); } }); } };
const env = { DB, JWT_SECRET: 't', SETUP_CODE: 'go', ASSETS: { fetch: async () => new Response(fs.readFileSync('public/index.html'), { headers: { 'content-type': 'text/html' } }) } };
const B = 'http://localhost:8798';
const srv = http.createServer(async (q, s) => { const ch = []; for await (const c of q) ch.push(c); const r = await worker.fetch(new Request(B + q.url, { method: q.method, headers: q.headers, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(ch) }), env); const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); s.writeHead(r.status, h); s.end(Buffer.from(await r.arrayBuffer())); }).listen(8798);
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const br = await chromium.launch(); const errs = [];
fs.writeFileSync('/tmp/face.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
async function phone(name) { // each person = their own phone = own browser profile + own fingerprint sensor
  const ctx = await br.newContext({ viewport: { width: 390, height: 800 } }); const page = await ctx.newPage(); page.on('pageerror', e => errs.push(name + ': ' + e.message)); page.on('dialog', d => d.accept('Newpass123'));
  const cdp = await ctx.newCDPSession(page); await cdp.send('WebAuthn.enable'); const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  return { page, cdp, authenticatorId, ctx };
}
const signIn = async (p, code, idf, pw, photo) => { await p.page.goto(B); await p.page.fill('#school', code); await p.page.fill('#idf', idf); await p.page.fill('#pw', pw); await p.page.click('#go'); await p.page.waitForSelector('#bio'); if (photo) await p.page.setInputFiles('#photo', '/tmp/face.png'); await p.page.click('#bio'); await p.page.waitForSelector('header'); };
// school signs up by API (public form), owner approves in UI
let r = await (await fetch(B + '/api/school/signup', { method: 'POST', body: JSON.stringify({ schoolName: 'Lagos Poly', adminName: 'Dr Admin', email: 'a@lp.edu', password: 'password1' }) })).json(); const code = r.code;
const own = await phone('owner'); await own.page.goto(B + '/#owner'); await own.page.fill('input[type=email]', 'o@s.com'); const pws = own.page.locator('input[type=password]'); await pws.nth(0).fill('password1'); await pws.nth(1).fill('go'); await own.page.click('button:has-text("Sign in")');
await own.page.waitForSelector('[data-approve]'); await own.page.click('[data-approve=' + code + ']'); await own.page.waitForSelector('text=active'); ok(true, 'owner approves school in the browser');
// admin enrols fingerprint
const ad = await phone('admin'); await signIn(ad, code, 'a@lp.edu', 'password1', false); ok(true, 'admin registers device and signs in');
await ad.page.click('[data-v=people]'); await ad.page.fill('#bulk', 'Mr Bako, bako@lp.edu, lecturer, lecturer123\nAda Eze, ND/1, student, student111\nBayo Ola, ND/2, student, student222'); await ad.page.click('#addp'); await ad.page.waitForSelector('#creds'); ok(true, 'people added with credentials table');
await ad.page.click('[data-v=academics]');
const addF = async (ph, val) => { await ad.page.fill(`[placeholder="${ph}"]`, val); await ad.page.press(`[placeholder="${ph}"]`, 'Enter'); await ad.page.waitForTimeout(250); };
await addF('New department', 'Computer Science'); await addF('e.g. 2025/26 First', '2025/26 First');
await ad.page.fill('[placeholder="Programme, e.g. ND Computer Science"]', 'ND Computer Science'); await ad.page.selectOption('.card:has-text("Programmes") select', { label: 'Computer Science' }); await ad.page.fill('[placeholder="Levels, e.g. ND1,ND2"]', 'ND1,ND2'); await ad.page.press('[placeholder="Levels, e.g. ND1,ND2"]', 'Enter'); await ad.page.waitForSelector('text=ND Computer Science (ND1,ND2)');
await ad.page.fill('[placeholder="Code, e.g. COM111"]', 'COM111'); await ad.page.fill('[placeholder="Title"]', 'Intro to Computing'); await ad.page.fill('[placeholder="Level, e.g. ND1"]', 'ND1'); await ad.page.press('[placeholder="Title"]', 'Enter'); await ad.page.waitForSelector('summary:has-text("COM111")'); ok(true, 'department, programme, semester and course created');
await ad.page.click('[data-v=people]'); await ad.page.waitForSelector('table'); const sels = ad.page.locator('td select'); for (let i = 0; i < await sels.count(); i++) await sels.nth(i).selectOption({ label: 'ND Computer Science ND1' });
await ad.page.click('[data-v=academics]'); await ad.page.click('summary:has-text("COM111")'); await ad.page.selectOption('#lec-COM111', { label: 'Mr Bako' }); await ad.page.click('details[open] button:has-text("Assign")'); await ad.page.waitForSelector('summary:has-text("COM111")'); await ad.page.click('summary:has-text("COM111")');
await ad.page.selectOption('#prog-COM111', { label: 'ND Computer Science' }); await ad.page.fill('details[open] [placeholder="Level"]', 'ND1'); await ad.page.click('details[open] button:has-text("Enrol")'); await ad.page.waitForSelector('summary:has-text("COM111 · Intro to Computing (2 students)")'); ok(true, 'lecturer assigned, programme level enrolled (2 students)');
// lecturer
const lc = await phone('lecturer'); await signIn(lc, code, 'bako@lp.edu', 'lecturer123', true); await lc.page.click('[data-course=COM111]');
await lc.page.click('summary:has-text("Add a lesson")'); await lc.page.fill('details[open] input[required]', 'Week 1: Hardware'); await lc.page.fill('details[open] textarea', 'CPU, RAM and storage'); await lc.page.click('button:has-text("Save lesson")'); await lc.page.waitForSelector('summary:has-text("Week 1: Hardware")'); ok(true, 'lecturer adds lesson');
await lc.page.click('summary:has-text("Set an assignment")'); await lc.page.fill('details[open] input[required]', 'HW1'); await lc.page.click('details[open] button:has-text("Create")'); await lc.page.waitForSelector('summary:has-text("HW1")');
await lc.page.click('summary:has-text("Build a quiz")'); await lc.page.fill('[placeholder="Quiz title"]', 'Quiz 1'); await lc.page.fill('[placeholder="Question"]', 'What is RAM?'); await lc.page.fill('[placeholder="Option 1"]', 'Memory'); await lc.page.fill('[placeholder="Option 2"]', 'Disk'); await lc.page.click('#savequiz'); await lc.page.waitForSelector('b:has-text("Quiz 1")');
await lc.page.click('.item:has-text("Quiz 1") button:has-text("Open")'); await lc.page.waitForSelector('button:has-text("Close")'); ok(true, 'assignment and quiz created, quiz opened');
await lc.page.fill('[placeholder="Title, e.g. Week 3 class"]', 'Week 1 class'); await lc.page.click('#openatt'); await lc.page.waitForSelector('text=0 present'); ok(true, 'attendance opened');
// student
const st = await phone('student'); await signIn(st, code, 'nd/1', 'student111', true); await st.page.click('[data-course=COM111]'); await st.page.waitForSelector('summary:has-text("Week 1: Hardware")'); ok(true, 'student signs in with biometric and sees lesson');
await st.page.click('summary:has-text("HW1")'); await st.page.fill('details[open] textarea', 'My answer'); await st.page.click('[data-submit=HW1]'); await st.page.waitForSelector('.pill:has-text("Submitted")', { state: 'attached' }); ok(true, 'student submits assignment');
await st.page.click('[data-quiz="Quiz 1"]'); await st.page.waitForSelector('#qsubmit'); await st.page.check('label:has-text("Memory") input'); await st.page.click('#qsubmit'); await st.page.waitForSelector('text=1 / 1'); ok(true, 'student takes quiz, auto-marked 1/1'); await st.page.click('#qdone');
await st.page.click('[data-checkin="Week 1 class"]'); await st.page.waitForSelector('.pill:has-text("Present")'); ok(true, 'attendance with fingerprint/face');
// a friend cannot check in using the wrong phone: second student signs in on ANOTHER phone that never registered -> must enrol, cannot reuse Ada's
const friend = await phone('friend'); await friend.page.goto(B); await friend.page.fill('#school', code); await friend.page.fill('#idf', 'nd/1'); await friend.page.fill('#pw', 'student111'); await friend.page.click('#go'); await friend.page.waitForSelector('#bio'); const t = await friend.page.textContent('h1'); ok(/Confirm/.test(t), 'Ada already has a device: a second phone is asked to verify, and cannot'); await friend.page.click('#bio'); await friend.page.waitForSelector('.err'); ok(true, "another phone's unlock is refused");
// lecturer sees attendance + photo, saves scores; admin releases; student sees result
await lc.page.reload(); await lc.page.click('[data-course=COM111]').catch(() => {}); await lc.page.waitForSelector('text=1 present'); await lc.page.click('button:has-text("1 present")'); await lc.page.waitForSelector('text=Ada Eze'); await lc.page.click('button:has-text("Photo")'); await lc.page.waitForSelector('img.ph'); ok(true, 'lecturer sees attendance and registration photo'); await lc.page.keyboard.press('Escape'); await lc.page.reload(); await lc.page.waitForSelector('[data-course=COM111]'); await lc.page.click('[data-course=COM111]');
await lc.page.fill('[data-ca="ND/1"]', '25'); await lc.page.fill('[data-exam="ND/1"]', '55'); await lc.page.click('#savescores'); await lc.page.waitForSelector('text=Saved 2 scores'); ok(true, 'lecturer saves scores');
await ad.page.click('[data-v=academics]'); await ad.page.click('summary:has-text("COM111")'); await ad.page.click('details[open] button:has-text("Release results")'); await ad.page.waitForSelector('summary:has-text("COM111")'); 
await st.page.click('[data-v=results]'); await st.page.waitForSelector('text=GPA 4.00'); ok(true, 'student sees released result, GPA 4.00 (A)');
await ad.page.click('[data-v=people]'); await ad.page.click('tr:has-text("Ada Eze") button:has-text("Transcript")'); await ad.page.waitForSelector('#tr:has-text("CGPA 4.00")'); ok(true, 'admin opens transcript');
await st.page.screenshot({ path: '/tmp/learn-student.png' }); await lc.page.screenshot({ path: '/tmp/learn-lect.png', fullPage: true });
for (const p of [ad, lc, st, own, friend]) { const w = await p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth); if (!w) ok(false, 'horizontal overflow on a phone'); }
ok(!errs.length, 'no browser errors ' + errs.join(' | '));
console.log(fail ? fail + ' FAILED' : 'ALL PASSED'); await br.close(); srv.close(); process.exit(fail ? 1 : 0);
