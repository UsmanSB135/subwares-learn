// Test harness: SQLite behind a D1-shaped interface, the real migration files, a mocked Resend.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import worker from '../src/worker.js';

export const origin = 'https://learn.test';
export const sent = []; // captured emails
globalThis.fetch = async (url, init) => {
  if (String(url).includes('api.resend.com')) { sent.push(JSON.parse(init.body)); return new Response('{"id":"x"}', { status: 200 }); }
  throw new Error('unexpected fetch ' + url);
};
export function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const nz = (a) => a.map((x) => (x === undefined ? null : typeof x === 'boolean' ? +x : x));
  const bound = (st, a) => ({
    _go: () => { const r = st.run(...a); return { meta: { changes: Number(r.changes) } }; },
    first: async () => st.get(...a) || null,
    all: async () => ({ results: st.all(...a) }),
    run: async () => { const r = st.run(...a); return { meta: { changes: Number(r.changes) } }; },
  });
  const DB = {
    prepare(sql) { const st = db.prepare(sql); return Object.assign(bound(st, []), { bind: (...a) => bound(st, nz(a)) }); },
    async batch(list) { db.exec('BEGIN'); try { const out = list.map((s) => s._go()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
  return { db, DB };
}
export function migrate(db, upTo = 99, from = 0) {
  for (const f of fs.readdirSync(new URL('../migrations/', import.meta.url)).sort()) {
    if (parseInt(f, 10) <= upTo && parseInt(f, 10) >= from) db.exec(fs.readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
  }
}
export function makeEnv(DB) {
  return { DB, OWNER_EMAIL: 'owner@subwares.com', BOOTSTRAP_TOKEN: 'boot', SITE_URL: origin, RESEND_API_KEY: 'k', CONTACT_EMAIL: 'info@subwares.com', FROM_EMAIL: 'no-reply@subwares.com',
    ASSETS: { fetch: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) } };
}
let ipn = 1;
export function client(env) {
  const jar = {};
  const call = async (method, path, { body, school, as, ip } = {}) => {
    const headers = { 'content-type': 'application/json', 'cf-connecting-ip': ip || '10.0.' + (ipn++ % 250) + '.' + (ipn % 250), origin };
    if (school) headers['x-school'] = school;
    if (as && jar[as]) headers.cookie = jar[as];
    const r = await worker.fetch(new Request(origin + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const sc = r.headers.get('set-cookie');
    if (sc && as) jar[as] = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { s: r.status, j: ct.includes('json') ? await r.json() : null, raw: r };
  };
  const login = async (as, email, password, school) => { const r = await call('POST', '/api/auth/login', { body: { email, password }, as }); return r; };
  return { call, login, jar };
}
let failures = 0;
export const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== undefined ? '  ' + JSON.stringify(x).slice(0, 300) : '')); if (!c) failures++; };
export const done = () => { console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED'); process.exit(failures ? 1 : 0); };
