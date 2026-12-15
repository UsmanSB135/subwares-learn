'use strict';
// Start-up: one-time owner setup, theme, session, first route.
(async () => {
  const { S, esc, api, post } = SW;
  if (location.pathname === '/setup') {
    SW.header = () => { document.getElementById('top').innerHTML = '<a class="brand" href="/"><span class="bt"><span>SUBWARES</span><small>LMS · SETUP</small></span></a>'; };
    SW.header();
    let avail = false; try { avail = (await api('/setup/status')).available; } catch { /* unavailable */ }
    SW.render(avail ? `<div class="wrap narrow"><div class="card"><h2>Create the platform owner</h2><p class="muted">One time only. Use the OWNER_EMAIL you set in Cloudflare and your BOOTSTRAP_TOKEN secret.</p><form data-form="setup"><label>Full name<input name="full_name" required></label><label>Email<input name="email" type="email" required></label><label>Password (10+ characters)<input name="password" type="password" minlength="10" required></label><label>Setup token<input name="bootstrap_token" type="password" required></label><button class="btn" type="submit">Create owner</button><p class="formmsg"></p></form></div></div>` : '<div class="wrap narrow"><div class="callout"><h3>Setup is closed</h3><p>The platform owner already exists. <a href="/">Go to the site</a>.</p></div></div>');
    SW.forms.setup = async (f) => { await post('/setup/owner', SW.formObj(f)); location.href = '/'; };
    document.getElementById('foot').innerHTML = '';
    return;
  }
  try {
    if (S.slug) {
      try { S.cfg = await api('/config'); }
      catch (x) {
        S.blocked = x.message; S.cfg = { school: { name: S.slug, slug: S.slug, design: {}, has_logo: false, contact_email: '' }, pages: {}, is_default_school: false };
        if (x.status === 404) { SW.render(`<div class="wrap narrow"><div class="callout bad"><h3>School not found</h3><p>There is no school at this link. <a href="/">See all schools</a>.</p></div></div>`); SW.header(); return; }
      }
    } else S.platform = await api('/platform/public');
    SW.theme(SW.design());
    await SW.refreshMe();
    if (S.blocked) {
      SW.render(`<div class="wrap narrow"><div class="callout warn"><h3>${esc(S.blocked)}</h3><p>If you applied for this school, <a href="#/login">log in</a> to check its status.</p></div></div>`);
      SW.header();
      if (S.me) { try { S.cfg = await api('/config'); S.blocked = null; SW.theme(SW.design()); } catch { /* still closed */ } }
      if (S.blocked) { SW.header(); if (location.hash && location.hash !== '#/') SW.route(); return; }
    }
  } catch (x) { SW.render(`<div class="wrap"><div class="callout bad">${esc(x.message)}</div></div>`); return; }
  SW.route();
})();
