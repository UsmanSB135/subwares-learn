// Shared helpers: responses, validation, password hashing, sessions, rate limiting.

const enc = new TextEncoder();

// Cloudflare Workers caps PBKDF2 at 100,000 iterations (higher values throw at runtime).
export const PBKDF2_ITERATIONS = 100000;
export const SESSION_DAYS = 7;
export const COOKIE_NAME = 'sw_session';

// ---------- responses ----------
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    },
  });
}
export const fail = (message, status = 400) => json({ error: message }, status);

export const PAGE_SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy':
    "default-src 'self'; img-src 'self' data: https://subwares.com; style-src 'self'; script-src 'self'; " +
    "connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

// ---------- small utilities ----------
export const uid = () => crypto.randomUUID();
export const clean = (v, max = 255) => String(v ?? '').trim().slice(0, max);
export const normEmail = (v) => clean(v, 254).toLowerCase();
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const isHexColor = (v) => /^#[0-9a-fA-F]{6}$/.test(String(v || ''));
export const slugify = (v) =>
  String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

export async function readBody(req) {
  try {
    const text = await req.text();
    if (text.length > 100000) return {};
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

// ---------- crypto ----------
export function b64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export const sha256 = async (text) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));

export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations, hash: 'SHA-256' }, key, 256);
  return b64url(bits);
}
export async function hashPassword(password) {
  const salt = randomToken(16);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${await derive(password, salt, PBKDF2_ITERATIONS)}`;
}
export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Math.min(parseInt(parts[1], 10) || 0, PBKDF2_ITERATIONS);
  if (!iterations) return false;
  return safeEqual(await derive(password, parts[2], iterations), parts[3]);
}
export const burnPasswordTime = () => derive('x', 'dummy-salt', PBKDF2_ITERATIONS);

// ---------- cookies & sessions ----------
export function readCookie(req, name) {
  const m = (req.headers.get('Cookie') || '').match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}
export const sessionCookie = (token) =>
  `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
export const clearCookie = () => `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export async function createSession(env, userId) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await env.DB.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
    .bind(await sha256(token), userId, expires).run();
  return token;
}
export async function loadUser(req, env) {
  const token = readCookie(req, COOKIE_NAME);
  if (!token) return null;
  return env.DB.prepare(
    `SELECT u.id,u.full_name,u.email,u.role,u.status FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=? AND s.expires_at>? AND u.status='active'`)
    .bind(await sha256(token), new Date().toISOString()).first();
}

// ---------- rate limiting (D1 backed) ----------
export async function allow(env, key, max, windowMs) {
  const now = Date.now();
  const row = await env.DB.prepare('SELECT count,window_start FROM rate_limits WHERE key=?').bind(key).first();
  if (!row || now - row.window_start > windowMs) {
    await env.DB.prepare('INSERT OR REPLACE INTO rate_limits(key,count,window_start) VALUES(?,1,?)').bind(key, now).run();
    return true;
  }
  if (row.count >= max) return false;
  await env.DB.prepare('UPDATE rate_limits SET count=count+1 WHERE key=?').bind(key).run();
  return true;
}
export const clientIp = (req) => req.headers.get('CF-Connecting-IP') || 'unknown';

// ---------- audit ----------
export async function audit(env, schoolId, userId, action, entityType = null, entityId = null, details = '') {
  try {
    await env.DB.prepare(
      'INSERT INTO audit_logs(id,school_id,actor_id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?,?,?)')
      .bind(uid(), schoolId || null, userId || null, action, entityType, entityId, String(details).slice(0, 500)).run();
  } catch { /* auditing must never break a request */ }
}
