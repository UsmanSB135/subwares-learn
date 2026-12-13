// Small shared helpers: responses, ids, hashing, signed sessions, email, markdown.
export const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
export const bad = (m, s = 400) => J({ error: m }, s);
export const DAY = 86400000;
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const rid = (p = '') => p + b64u(crypto.getRandomValues(new Uint8Array(9)));
export const low = s => String(s || '').trim().toLowerCase();
export const str = (v, n = 500) => String(v == null ? '' : v).replace(/\r/g, '').slice(0, n);
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const randCode = (n = 8) => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (const x of crypto.getRandomValues(new Uint8Array(n))) s += a[x % a.length]; return s; };
export const okPw = p => typeof p === 'string' && p.length >= 8 && p.length <= 100;
export const newSalt = () => b64u(crypto.getRandomValues(new Uint8Array(16)));
export async function hashPw(pw, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, k, 256));
}
export const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(x => x.toString(16).padStart(2, '0')).join('');
const hkey = env => crypto.subtle.importKey('raw', new TextEncoder().encode(env.JWT_SECRET || 'dev-secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
export async function signToken(env, claims, secs = 7 * 86400) {
  const body = b64u(new TextEncoder().encode(JSON.stringify({ ...claims, exp: Date.now() + secs * 1000 })));
  return body + '.' + b64u(await crypto.subtle.sign('HMAC', await hkey(env), new TextEncoder().encode(body)));
}
export async function readToken(env, t) {
  try { const [body, sig] = String(t).split('.'); if (!body || !sig) return null;
    if (!(await crypto.subtle.verify('HMAC', await hkey(env), unb64u(sig), new TextEncoder().encode(body)))) return null;
    const c = JSON.parse(new TextDecoder().decode(unb64u(body))); return c.exp > Date.now() ? c : null; } catch (e) { return null; }
}
export async function sendMail(env, to, subject, text) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || !to) return false;
  try { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }) }); return r.ok; } catch (e) { return false; }
}
/* ---- tiny safe markdown: headings, lists, quotes, images, links, bold, italic, code. No raw HTML is ever passed through. ---- */
const okUrl = u => /^(https?:\/\/|\/(?!\/)|mailto:|tel:|#)/i.test(u);
const inline = t => esc(t)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
  .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, a, u) => okUrl(u.replace(/&amp;/g, '&')) ? '<a href="' + u + '"' + (/^https?:/i.test(u) ? ' rel="noopener"' : '') + '>' + a + '</a>' : a);
export function md(src) {
  const out = []; let list = null, para = [];
  const flush = () => { if (para.length) { out.push('<p>' + inline(para.join(' ')) + '</p>'); para = []; } };
  const endList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
  for (const raw of String(src || '').split('\n')) {
    const l = raw.trimEnd(); let m;
    if (!l.trim()) { flush(); endList(); continue; }
    if ((m = l.match(/^(#{1,3})\s+(.*)$/))) { flush(); endList(); const n = Math.max(2, m[1].length); out.push('<h' + n + '>' + inline(m[2]) + '</h' + n + '>'); continue; }
    if ((m = l.match(/^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/))) { flush(); endList(); const u = m[2]; if (/^(\/media\/|https:\/\/)/.test(u)) out.push('<figure><img src="' + esc(u) + '" alt="' + esc(m[1]) + '" loading="lazy"></figure>'); continue; }
    if ((m = l.match(/^[-*]\s+(.*)$/))) { flush(); if (list !== 'ul') { endList(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + inline(m[1]) + '</li>'); continue; }
    if ((m = l.match(/^\d+[.)]\s+(.*)$/))) { flush(); if (list !== 'ol') { endList(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + inline(m[1]) + '</li>'); continue; }
    if ((m = l.match(/^>\s?(.*)$/))) { flush(); endList(); out.push('<blockquote>' + inline(m[1]) + '</blockquote>'); continue; }
    endList(); para.push(l.trim());
  }
  flush(); endList(); return out.join('\n');
}
