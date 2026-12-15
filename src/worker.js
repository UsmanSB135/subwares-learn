// Subwares Learn - Cloudflare Worker entry point.
//
//   /api/*   JSON API (see routes.js)
//   /s/<slug> a school's share link (serves the same app; the app reads the slug)
//   /setup   one-time owner setup page (redirects home once an owner exists)
//   others   static files from ./public

import { json, fail, loadUser, PAGE_SECURITY_HEADERS } from './lib.js';
import { setupAvailable } from './routes.js';
import { dispatch } from './core.js';

// A school is chosen by the app through the x-school header (set on /s/<slug> pages).
// No header = the platform itself (the learn.subwares.com landing page), which has no school.
async function resolveSchool(req, env) {
  const requested = (req.headers.get('x-school') || '').toLowerCase().trim().slice(0, 80);
  if (!requested) return { school: null };
  const school = await env.DB.prepare('SELECT * FROM schools WHERE slug=?').bind(requested).first();
  return { school: school || null, requested };
}
const PLATFORM_PATHS = /^\/api\/(health|setup\/|auth\/|platform\/|schools\/|certificates\/verify|files\/|me\/|notifications|school-logo|platform-logo)/;

// What may this user do in this school?  role: owner | school_admin | instructor | student | instructor_pending | null
async function loadAccess(user, school, env) {
  if (!user) return { role: null };
  if (user.role === 'owner') return { role: 'owner' };
  if (!school) return { role: null };
  const m = await env.DB.prepare('SELECT school_role,status FROM school_memberships WHERE school_id=? AND user_id=?')
    .bind(school.id, user.id).first();
  if (!m) return { role: null };
  if (m.status === 'active') return { role: m.school_role };
  if (m.status === 'pending' && m.school_role === 'instructor') return { role: 'instructor_pending' };
  return { role: null };
}

async function handleApi(req, env, url) {
  // CSRF defence: state-changing requests must come from this site.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.headers.get('Origin');
    if (origin) {
      let host = '';
      try { host = new URL(origin).host; } catch { /* invalid origin */ }
      if (host !== url.host) return fail('Cross-site requests are not allowed.', 403);
    }
  }
  const { school, requested } = await resolveSchool(req, env);
  const user = await loadUser(req, env);
  if (requested && !school) return fail('That school was not found. Check the link you were given.', 404);
  if (school && school.status !== 'active') {
    // Pending/suspended schools are visible only to the platform owner and to that school's own administrators.
    const a = await loadAccess(user, school, env);
    if (!(a.role === 'owner' || a.role === 'school_admin')) {
      return fail(school.status === 'pending' ? 'This school is waiting for approval by Subwares. It will open as soon as it is approved.' : 'This school is currently suspended.', 403);
    }
  }
  if (!school && !PLATFORM_PATHS.test(url.pathname)) return fail('Open your school page first.', 400);
  const access = await loadAccess(user, school, env);
  return dispatch({ req, env, url, method: req.method, path: url.pathname, user, school, access, params: {} });
}

function withSecurityHeaders(res) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(PAGE_SECURITY_HEADERS)) r.headers.set(k, v);
  return r;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(req, env, url);
      } catch (e) {
        console.error('API error', e && e.stack ? e.stack : e);
        return json({ error: 'Server error. Please try again; if it continues, contact info@subwares.com.' }, 500);
      }
    }

    // Single-page app shell. Request "/" (not "/index.html", which the asset layer redirects).
    if (url.pathname === '/setup' || url.pathname.startsWith('/s/')) {
      if (url.pathname === '/setup' && !(await setupAvailable(env))) {
        return Response.redirect(new URL('/', url).toString(), 302);
      }
      const shell = await env.ASSETS.fetch(new Request(new URL('/', url), { method: 'GET', headers: req.headers }));
      return withSecurityHeaders(shell);
    }

    return withSecurityHeaders(await env.ASSETS.fetch(req));
  },
};
