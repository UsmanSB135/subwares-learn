import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');
const B = 'http://localhost:8799';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const mk = async (vp = { width: 1280, height: 900 }) => { const ctx = await browser.newContext({ viewport: vp }); const p = await ctx.newPage(); p.on('console', (m) => { if (m.type() === 'error' && !/409/.test(m.text())) errors.push(m.text()); }); p.on('pageerror', (e) => errors.push('PAGEERR ' + e.message)); return p; };
const mail = async () => (await fetch(B + '/__mail')).json();
await fetch(B + '/api/setup/owner', { method: 'POST', headers: { 'content-type': 'application/json', origin: B }, body: JSON.stringify({ bootstrap_token: 'boot', full_name: 'Usman', email: 'owner@subwares.com', password: 'ownerpassword1' }) });

// 1. platform landing
let p = await mk(); await p.goto(B + '/'); await p.waitForSelector('.hero');
ok(await p.locator('.top a:has-text("Log in")').count() === 1 && await p.locator('.top a:has-text("Sign up")').count() === 1, 'platform: Log in and Sign up side by side in header');
ok(await p.locator('.authgrid .welcome').count() === 1 && await p.locator('.authgrid form[data-form=login]').count() === 1, 'platform: welcome panel and login form together');
ok(await p.locator('.welcome img.wm').count() === 1, 'platform: logo watermark present');
ok((await p.locator('.welcome').innerText()).includes('Welcome to Subwares LMS'), 'platform: Subwares LMS welcome text');
ok(await p.locator('.dir .card:has-text("SUBWARES SOLUTIONS")').count() === 1, 'platform: Subwares Solutions listed as a school');
await p.screenshot({ path: '/tmp/shot-platform.png', fullPage: true });

// 2. school page
await p.goto(B + '/s/subwares-solutions'); await p.waitForSelector('.hero');
ok((await p.locator('.welcome').innerText()).includes('Welcome to Subwares Solutions School'), 'school: its own welcome text');
ok((await p.locator('.welcome').innerText()).includes('Forgot your password'), 'school: login instructions for students');
ok(await p.locator('.hero a:has-text("Log in")').count() === 1 && await p.locator('.hero a:has-text("Sign up")').count() === 1, 'school: Log in next to Sign up');
await p.screenshot({ path: '/tmp/shot-school.png', fullPage: true });

// 3. sign up as a student
await p.click('.top a:has-text("Sign up")'); await p.waitForSelector('form[data-form=signup]');
await p.fill('[name=full_name]', 'Ada Student'); await p.fill('[name=email]', 'ada@x.com'); await p.fill('[name=password]', 'adapassword12'); await p.click('form[data-form=signup] button[type=submit]');
await p.waitForSelector('h2:has-text("My learning")'); ok(true, 'student signs up and lands on My learning');
// apply to Advanced: needs a note
await p.waitForSelector('.card:has-text("Advanced") button[data-act=apply-course]', { timeout: 5000 }).catch(() => {});
const adv = p.locator('.card:has(h4:text-matches("Embedded|Advanced","i")) button[data-act=apply-course]').first();
await adv.click(); await p.waitForSelector('#mform textarea'); ok(true, 'Advanced asks for equivalent qualification note');
await p.click('#mform button.line'); 
await p.locator('.card:has(h4:text-matches("Foundations|Beginner","i")) button[data-act=apply-course]').first().click(); await p.waitForTimeout(600);
ok(await p.locator('.badge.pending').count() >= 1, 'student applied to Beginner (pending)');

// 4. owner logs in, approves
const o = await mk(); await o.goto(B + '/s/subwares-solutions#/login'); await o.waitForSelector('form[data-form=login]');
await o.fill('[name=email]', 'owner@subwares.com'); await o.fill('[name=password]', 'ownerpassword1'); await o.click('form[data-form=login] button[type=submit]');
await o.waitForSelector('h2:has-text("My learning")'); ok(await o.locator('.top a:has-text("Administration")').count() === 1, 'owner sees Administration in the school');
await o.goto(B + '/s/subwares-solutions#/admin/enrol'); await o.waitForSelector('table');
await o.click('button[data-act=approve-enr]'); await o.waitForSelector('#mform'); await o.click('#mform button[type=submit]'); await o.waitForTimeout(700);
ok(await o.locator('.badge.approved').count() >= 1, 'administrator approves the enrolment');

// 5. student opens the course
await p.goto(B + '/s/subwares-solutions#/dash'); await p.reload(); await p.waitForSelector('h2:has-text("My learning")');
await p.click('.card a:has-text("Continue")'); await p.waitForSelector('.weekbox');
ok(await p.locator('.weekbox').count() >= 4, 'course shows its weeks (Moodle-style)');
ok(await p.locator('.index a').count() > 8, 'course index sidebar lists activities');
await p.screenshot({ path: '/tmp/shot-course.png', fullPage: false });
await p.click('.weekbox a[href*="#/l/"]'); await p.waitForSelector('button[data-act=done]'); await p.click('button[data-act=done]'); await p.waitForSelector('button:has-text("Mark as not done")');
ok(true, 'lesson marked done');
// assignment submit with text
await p.goBack(); await p.waitForSelector('.weekbox');
await p.locator('details.weekbox').nth(3).locator('summary').click();
await p.locator('details.weekbox').nth(3).locator('a[href*="#/a/"]').first().click(); await p.waitForSelector('form[data-form=submit]');
await p.fill('form[data-form=submit] textarea', 'My components sheet'); await p.click('form[data-form=submit] button[type=submit]'); await p.waitForSelector('.callout:has-text("Your submission")');
ok(true, 'assignment submitted');
// quiz
await p.goBack(); await p.waitForSelector('.weekbox'); await p.locator('details.weekbox').nth(3).locator('summary').click();
await p.locator('details.weekbox').nth(3).locator('a[href*="#/q/"]').first().click(); await p.waitForSelector('form[data-form=attempt]');
for (const g of await p.locator('fieldset.q').all()) await g.locator('input[type=radio]').first().check();
await p.click('form[data-form=attempt] button[type=submit]'); await p.waitForSelector('.callout h3:has-text("Score")'); ok(true, 'quiz auto-marked with review');

// 6. teacher side: owner grades via UI
await o.goto(B + '/s/subwares-solutions#/c/course-subwares-foundations'); await o.waitForSelector('.weekbox');
await o.locator('details.weekbox').nth(3).locator('summary').click(); await o.locator('details.weekbox').nth(3).locator('a[href*="#/a/"]').first().click();
await o.waitForSelector('button[data-act=grade]'); await o.click('button[data-act=grade]'); await o.waitForSelector('#mform');
for (const i of await o.locator('#mform input[type=number]').all()) await i.fill('3');
await o.click('#mform button[type=submit]'); await o.waitForTimeout(700); ok(await o.locator('.badge.graded').count() >= 1, 'instructor grades with rubric');
await o.goto(B + '/s/subwares-solutions#/c/course-subwares-foundations/gradebook'); await o.waitForSelector('h3:has-text("Gradebook")'); ok((await o.locator('table').innerText()).includes('Ada Student'), 'gradebook lists the student');

// 7. forgot password end to end
const f = await mk(); await f.goto(B + '/s/subwares-solutions#/forgot'); await f.waitForSelector('form[data-form=forgot]');
await f.fill('[name=email]', 'ada@x.com'); await f.click('form[data-form=forgot] button'); await f.waitForSelector('.formmsg.ok');
const m = (await mail()).filter((x) => x.to[0] === 'ada@x.com' && /reset/i.test(x.subject)).pop();
const link = /(http:[^\s"'<]+#reset=[\w-]+)/.exec(m.html)[1]; ok(link.includes('/s/subwares-solutions#reset='), 'reset email links back to the school page');
await f.goto(link); await f.waitForSelector('form[data-form=reset]'); await f.fill('[name=password]', 'newadapass123'); await f.fill('[name=again]', 'newadapass123'); await f.click('form[data-form=reset] button');
await f.waitForSelector('form[data-form=login]'); await f.fill('[name=email]', 'ada@x.com'); await f.fill('[name=password]', 'newadapass123'); await f.click('form[data-form=login] button[type=submit]');
await f.waitForSelector('h2:has-text("My learning")'); ok(true, 'forgot password: reset and log in with the new password');

// 8. school design editor
await o.goto(B + '/s/subwares-solutions#/admin/design'); await o.waitForSelector('form[data-form=design]');
await o.fill('[name=welcome_title]', 'Hello from the design editor'); await o.fill('[name=student_notes]', 'Step one\nStep two');
await o.locator('[name=accent]').evaluate((e) => { e.value = '#ff6600'; e.dispatchEvent(new Event('input', { bubbles: true })); });
await o.selectOption('[name=layout]', 'stacked'); await o.click('form[data-form=design] button[type=submit]'); await o.waitForSelector('.formmsg.ok');
const g = await mk(); await g.goto(B + '/s/subwares-solutions#/login'); await g.waitForSelector('.welcome');
ok((await g.locator('.welcome').innerText()).includes('Hello from the design editor') && (await g.locator('.welcome').innerText()).includes('Step two'), 'school design: welcome text and instructions changed');
ok(await g.locator('.authgrid.stacked').count() === 1, 'school design: stacked layout');
ok((await g.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--teal'))).trim() === '#ff6600', 'school design: accent colour applied');
await g.goto(B + '/'); await g.waitForSelector('.hero'); ok((await g.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--teal'))).trim() !== '#ff6600', 'school colours do not leak to the platform page');
// 9. owner designs the platform
await o.goto(B + '/#/owner/design'); await o.waitForSelector('form[data-form=design]'); await o.fill('[name=welcome_title]', 'Platform hello'); await o.click('form[data-form=design] button[type=submit]'); await o.waitForSelector('.formmsg.ok');
await g.goto(B + '/'); await g.waitForSelector('.welcome'); ok((await g.locator('.welcome').innerText()).includes('Platform hello'), 'owner designs the platform landing page');
await o.goto(B + '/#/owner'); await o.waitForSelector('.stat'); ok(true, 'owner console overview opens');
// 10. school application -> approval
const s = await mk(); await s.goto(B + '/#/apply'); await s.waitForSelector('form[data-form=apply]');
await s.fill('[name=school_name]', 'Green Hill College'); await s.fill('[name=admin_name]', 'Mrs Green'); await s.fill('[name=email]', 'g@gh.edu'); await s.fill('[name=password]', 'greenpassword1'); await s.click('form[data-form=apply] button[type=submit]');
await s.waitForSelector('.callout:has-text("Application received")'); ok(true, 'school applies from the platform page');
await o.goto(B + '/#/owner/schools'); await o.waitForSelector('table'); await o.click('tr:has-text("Green Hill") button[data-act=school-status]'); await o.waitForTimeout(700);
ok(await o.locator('tr:has-text("Green Hill") .badge.active').count() === 1, 'owner approves the school');
await g.goto(B + '/s/green-hill-college'); await g.waitForSelector('.welcome'); ok((await g.locator('.welcome').innerText()).includes('Welcome to Green Hill College'), 'new school gets its own page and welcome text');
// 11. mobile
const mb = await mk({ width: 390, height: 800 }); await mb.goto(B + '/s/subwares-solutions'); await mb.waitForSelector('.hero');
ok(await mb.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'mobile: no horizontal scroll on school page');
await mb.goto(B + '/'); await mb.waitForSelector('.hero'); ok(await mb.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'mobile: no horizontal scroll on platform page');
console.log('console errors:', errors.length ? errors.slice(0, 8) : 'none');
if (errors.length) fails++;
await browser.close(); console.log(fails ? fails + ' FAILED' : 'E2E ALL PASSED'); process.exit(fails ? 1 : 0);
