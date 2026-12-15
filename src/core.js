// Shared routing core: route table, dispatcher, DB helpers and permission guards.
import { fail, clean } from './lib.js';
export const routes = [];
export const add = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:([a-z_]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

export async function dispatch(c) {
  for (const r of routes) {
    if (r.method !== c.method) continue;
    const m = c.path.match(r.re);
    if (!m) continue;
    c.params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    return r.handler(c);
  }
  return fail('API endpoint not found.', 404);
}

// ---------- helpers ----------
export const first = (c, sql, ...a) => c.env.DB.prepare(sql).bind(...a).first();
export const all = async (c, sql, ...a) => (await c.env.DB.prepare(sql).bind(...a).all()).results;
export const run = (c, sql, ...a) => c.env.DB.prepare(sql).bind(...a).run();

export const isManager = (c) => c.access.role === 'owner' || c.access.role === 'school_admin';
export const need = {
  user: (c) => (c.user ? null : fail('Please sign in.', 401)),
  manager: (c) => (!c.user ? fail('Please sign in.', 401) : isManager(c) ? null : fail('School administrator access required.', 403)),
  owner: (c) => (!c.user ? fail('Please sign in.', 401) : c.user.role === 'owner' ? null : fail('Platform owner access required.', 403)),
  student: (c) => (!c.user ? fail('Please sign in.', 401) : c.access.role === 'student' ? null : fail('Student access in this school is required.', 403)),
};

export const shareUrl = (c, slug) => new URL('/s/' + slug, c.env.SITE_URL || c.url.origin).toString();
export const DESIGN_DEFAULTS = {
  primary: '#0b1f66', accent: '#1aa3e8', layout: 'split', watermark: true,
  hero_title: '', hero_text: '',
  welcome_title: '', welcome_text: '',
  student_notes: '', instructor_notes: '', login_note: '', footer_note: '',
};
const HEX = /^#[0-9a-fA-F]{6}$/;
const cut = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
export function parseDesign(raw, legacyColor) {
  let d = {};
  try { d = raw ? JSON.parse(raw) : {}; } catch { d = {}; }
  const out = { ...DESIGN_DEFAULTS, ...d };
  if (!HEX.test(out.primary)) out.primary = DESIGN_DEFAULTS.primary;
  if (!HEX.test(out.accent)) out.accent = HEX.test(legacyColor || '') ? legacyColor : DESIGN_DEFAULTS.accent;
  if (!['split', 'stacked'].includes(out.layout)) out.layout = 'split';
  out.watermark = out.watermark !== false;
  return out;
}
export function cleanDesign(d, prev) {
  const o = { ...prev };
  if (HEX.test(d.primary || '')) o.primary = d.primary;
  if (HEX.test(d.accent || '')) o.accent = d.accent;
  if (['split', 'stacked'].includes(d.layout)) o.layout = d.layout;
  if (d.watermark !== undefined) o.watermark = !!d.watermark;
  const lim = { hero_title: 120, hero_text: 600, welcome_title: 120, welcome_text: 2000, student_notes: 2000, instructor_notes: 2000, login_note: 600, footer_note: 400 };
  for (const k of Object.keys(lim)) if (d[k] !== undefined) o[k] = cut(d[k], lim[k]);
  return o;
}
export const publicSchool = (s) => ({
  name: s.name, slug: s.slug, description: s.description, logo_url: s.logo_url,
  brand_color: s.brand_color, contact_email: s.contact_email,
  design: parseDesign(s.design_json, s.brand_color), has_logo: !!s.logo_data,
});
export async function courseInSchool(c, courseId) {
  return first(c, 'SELECT * FROM courses WHERE id=? AND school_id=?', courseId, c.school.id);
}
export async function canTeach(c, courseId) {
  if (isManager(c)) return true;
  if (c.access.role !== 'instructor') return false;
  return !!(await first(c, 'SELECT id FROM course_assignments WHERE course_id=? AND instructor_id=? AND school_id=?',
    courseId, c.user.id, c.school.id));
}

export function safeUrl(v) {
  const s = clean(v, 1000);
  if (!s) return '';
  try { const u = new URL(s); return ['http:', 'https:'].includes(u.protocol) ? u.toString() : ''; } catch { return ''; }
}
