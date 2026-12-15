// Local dev server for browser tests: the real worker + migrated in-memory SQLite + static files from /public.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { makeDb, migrate, sent } from './harness.mjs';
import worker from '../src/worker.js';
const { db, DB } = makeDb(); migrate(db);
const pub = new URL('../public/', import.meta.url).pathname;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const PORT = Number(process.env.PORT || 8799);
const env = { DB, OWNER_EMAIL: 'owner@subwares.com', BOOTSTRAP_TOKEN: 'boot', SITE_URL: 'http://localhost:' + PORT, RESEND_API_KEY: 'k', CONTACT_EMAIL: 'info@subwares.com', FROM_EMAIL: 'no-reply@subwares.com', DEFAULT_SCHOOL_SLUG: 'subwares-solutions',
  ASSETS: { fetch: async (req) => { let p = new URL(req.url).pathname; if (p === '/' || !path.extname(p)) p = '/index.html'; const f = path.join(pub, p); if (!f.startsWith(pub) || !fs.existsSync(f)) return new Response('nf', { status: 404 }); const h = fs.readFileSync(f); return new Response(h, { headers: { 'content-type': types[path.extname(f)] || 'application/octet-stream' } }); } } };
http.createServer(async (rq, rs) => {
  const chunks = []; for await (const c of rq) chunks.push(c);
  const u = 'http://localhost:' + PORT + rq.url;
  if (rq.url === '/__mail') { rs.setHeader('content-type', 'application/json'); return rs.end(JSON.stringify(sent)); }
  const r = await worker.fetch(new Request(u, { method: rq.method, headers: { ...rq.headers, origin: 'http://localhost:' + PORT }, body: ['GET', 'HEAD'].includes(rq.method) ? undefined : Buffer.concat(chunks) }), env);
  const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; if (sc.length) h['set-cookie'] = sc;
  rs.writeHead(r.status, h); rs.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log('ready ' + PORT));
