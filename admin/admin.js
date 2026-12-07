/**
 * Havilah website admin.
 * Edits the site's _data/*.json files. Changes are kept as a draft in this browser
 * until "Publish to website", which sends them to /api/admin/publish (a Netlify Function)
 * that commits them to GitHub; Netlify then redeploys the site.
 */
'use strict';
{
  const API = '/api/admin';
  const FILES = ['projects', 'investment', 'team', 'home', 'about', 'services', 'company'];
  const LABEL = { projects: 'Projects', investment: 'Investment units', team: 'Team', home: 'Home page text', about: 'About page text', services: 'Services page text', company: 'Contact and bank details' };
  const DRAFT_KEY = 'havilah_admin_draft_v2';
  const DONE_KEY = 'havilah_admin_enquiries_done';
  const PLANS = ['Outright (1–3 months)', '6 payments (1–6 months)', '12 payments (1–12 months)'];
  const CATS = ['residential', 'commercial', 'institutional'];

  let live = {};      // what is published
  let data = {};      // what is being edited
  let blobs = {};     // uploaded photo path -> GitHub blob sha (not yet published)
  const previews = {}; // uploaded photo path -> local preview URL
  let view = 'start';
  const open = {};    // list path -> index of the open card
  let session = {};
  let enquiries = null;
  let enqFilter = 'new';
  let justPublished = false;

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  // ── API ──
  async function api(path, opts = {}) {
    const res = await fetch(API + path, {
      credentials: 'same-origin',
      ...opts,
      headers: { 'x-havilah-admin': '1', ...(opts.body ? { 'content-type': 'application/json' } : {}) }
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== '/login' && path !== '/session') { showLogin('Your session ended. Please sign in again. Your changes are kept.'); }
    if (!res.ok) throw Object.assign(new Error(body.error || `Something went wrong (${res.status}).`), { status: res.status });
    return body;
  }

  // ── Toast ──
  let toastTimer;
  function toast(msg, err = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('err', err);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, err ? 6000 : 3000);
  }

  // ── Sign in ──
  function showLogin(msg = '') {
    $('#app').hidden = true;
    $('#login').hidden = false;
    const m = $('#login-msg');
    m.textContent = msg;
    m.hidden = !msg;
    $('#login-password').value = '';
    $('#login-password').focus();
  }

  $('#pw-toggle').addEventListener('click', () => {
    const i = $('#login-password');
    i.type = i.type === 'password' ? 'text' : 'password';
    $('#pw-toggle').textContent = i.type === 'password' ? 'Show' : 'Hide';
  });

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = $('#login-password').value;
    if (!pw) { showLogin('Enter your password.'); return; }
    const btn = $('#login-btn');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      await api('/login', { method: 'POST', body: JSON.stringify({ password: pw }) });
      await boot();
    } catch (err) {
      showLogin(err.status === 429 ? 'Too many attempts. Wait a minute and try again.' : err.message);
    } finally {
      btn.disabled = false; btn.textContent = 'Sign in';
    }
  });

  async function boot() {
    try {
      session = await api('/session');
    } catch (err) {
      showLogin(err.status === 503 ? err.message : '');
      return;
    }
    await loadContent();
    $('#login').hidden = true;
    $('#app').hidden = false;
    const warn = $('#setup-warning');
    warn.hidden = session.publishing;
    warn.textContent = session.publishing ? '' : 'Publishing is not connected yet, so changes cannot go live. Ask your web developer to add the GitHub token in Netlify.';
    go(location.hash.slice(1) || 'start');
    if (session.enquiries) loadEnquiries(true);
  }

  // ── Content and drafts ──
  async function loadContent() {
    const t = Date.now();
    const got = await Promise.all(FILES.map(f => fetch(`../_data/${f}.json?t=${t}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({}))));
    FILES.forEach((f, i) => { live[f] = got[i] || {}; });
    data = clone(live);
    blobs = {};
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      if (d && d.data) {
        FILES.forEach(f => { if (d.data[f]) data[f] = d.data[f]; });
        blobs = d.blobs || {};
        if (changed().length) toast(`Restored your unpublished changes from ${new Date(d.saved).toLocaleString()}.`);
      }
    } catch (e) { /* ignore a broken draft */ }
  }

  const changed = () => FILES.filter(f => JSON.stringify(data[f]) !== JSON.stringify(live[f]));

  function touched() {
    justPublished = false;
    const ch = changed();
    try {
      if (ch.length) localStorage.setItem(DRAFT_KEY, JSON.stringify({ data: Object.fromEntries(ch.map(f => [f, data[f]])), blobs, saved: Date.now() }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch (e) { toast('This browser could not save a draft. Publish soon so nothing is lost.', true); }
    bar();
  }

  function bar() {
    const ch = changed();
    const p = $('#publish');
    p.classList.toggle('dirty', ch.length > 0);
    p.classList.toggle('done', !ch.length && justPublished);
    $('#publish-text').textContent = ch.length
      ? `Not yet on the website: ${ch.map(f => LABEL[f]).join(', ')}.`
      : justPublished ? 'Published. The website shows your changes in about a minute.' : 'Everything is published.';
    $('#publish-btn').disabled = !ch.length || !session.publishing;
    $('#discard-btn').hidden = !ch.length;
  }

  async function publish() {
    const ch = changed();
    if (!ch.length) return;
    normaliseTeam();
    const json = JSON.stringify(ch.map(f => data[f]));
    const used = Object.entries(blobs).filter(([p]) => json.includes(p)).map(([path, sha]) => ({ path, sha }));
    const btn = $('#publish-btn');
    btn.disabled = true; btn.textContent = 'Publishing…';
    try {
      await api('/publish', { method: 'POST', body: JSON.stringify({ data: Object.fromEntries(ch.map(f => [f, data[f]])), blobs: used }) });
      live = clone(data);
      blobs = {};
      localStorage.removeItem(DRAFT_KEY);
      justPublished = true;
      toast('Published to the website.');
    } catch (err) {
      toast(`Not published: ${err.message}`, true);
    } finally {
      btn.textContent = 'Publish to website';
      bar();
    }
  }

  function discard() {
    const ch = changed();
    if (!ch.length || !confirm(`Throw away your unpublished changes to ${ch.map(f => LABEL[f]).join(', ')}? This cannot be undone.`)) return;
    data = clone(live);
    blobs = {};
    localStorage.removeItem(DRAFT_KEY);
    render();
    bar();
    toast('Changes discarded.');
  }

  // ── Paths: "projects.projects.2.title" ──
  function getPath(path) { return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), data); }
  function setPath(path, value) {
    const keys = path.split('.');
    const last = keys.pop();
    const obj = keys.reduce((o, k) => (o[k] ??= /^\d+$/.test(k) ? [] : {}), data);
    obj[last] = value;
  }

  // ── Money helpers (stored like "₦2.4m – ₦2.8m" and "₦28m / ₦31m / ₦34m") ──
  const num = (s) => { const n = parseFloat(String(s ?? '').replace(/[^\d.]/g, '')); return isNaN(n) ? '' : n; };
  const m = (n) => (n === '' || n == null ? '' : `₦${+n}m`);
  const rentParts = (s) => { const p = String(s || '').split(/[–-]/).map(num); return [p[0] ?? '', p[p.length - 1] ?? '']; };
  const rentString = (lo, hi) => (lo === '' && hi === '') ? '' : (lo === hi || hi === '' ? m(lo) : lo === '' ? m(hi) : `${m(lo)} – ${m(hi)}`);
  const priceCell = (space, t, p) => num(String((space.prices || [])[t] || '').split('/')[p]);
  const tierYears = () => (data.investment.tiers || []).map(t => parseInt(t.label, 10) || '');

  // ── Photos ──
  const src = (path) => previews[path] || (path ? `../${path}` : '');
  const slug = (s) => String(s || 'photo').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'photo';
  let pickTarget = null;

  function pickPhoto(target) {
    pickTarget = target;
    const fi = $('#file-input');
    fi.multiple = !!target.multiple;
    fi.value = '';
    fi.click();
  }

  $('#file-input').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    const target = pickTarget;
    if (!files.length || !target) return;
    for (const file of files) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast(`${file.name} is not a JPEG, PNG or WebP photo.`, true); continue; }
      toast(`Uploading ${file.name}…`);
      try {
        const { blob, url } = await shrink(file);
        const path = `assets/images/uploads/${slug(target.name)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.jpg`;
        const base64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
        const out = await api('/upload', { method: 'POST', body: JSON.stringify({ path, base64 }) });
        blobs[out.path] = out.sha;
        previews[out.path] = url;
        target.done(out.path);
        touched();
        render();
        toast('Photo added. Publish to put it on the website.');
      } catch (err) {
        toast(`Photo not added: ${err.message}`, true);
      }
    }
  });

  // Resize to at most 1800px on the long side and save as JPEG, so pages stay fast.
  async function shrink(file) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    return { blob, url: URL.createObjectURL(blob) };
  }

  // Photos that are uploaded but not yet published have no file on the site after a reload.
  document.addEventListener('error', (e) => { if (e.target.tagName === 'IMG' && e.target.closest('#app')) { e.target.classList.add('missing'); e.target.alt = 'Photo appears after publishing'; } }, true);

  // ── Navigation ──
  function go(v) {
    view = VIEWS[v] ? v : 'start';
    if (location.hash.slice(1) !== view) history.replaceState(null, '', '#' + view);
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === view && a.closest('.side-nav')));
    render();
    window.scrollTo(0, 0);
    if (view === 'enquiries') loadEnquiries();
  }
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));

  function render() {
    $('#view').innerHTML = VIEWS[view]();
    bar();
  }

  // ── Building blocks ──
  const field = (label, path, { type = 'text', hint = '', rows = 0, mirror = false, cls = '' } = {}) => {
    const v = getPath(path) ?? '';
    const id = 'f-' + path.replace(/\./g, '-');
    const input = rows
      ? `<textarea id="${id}" data-k="${path}" class="${cls}" rows="${rows}">${esc(v)}</textarea>`
      : `<input id="${id}" type="${type}" data-k="${path}"${type === 'number' ? ' data-t="num" inputmode="decimal" min="0"' : ''}${mirror ? ' data-mirror' : ''} value="${esc(v)}" />`;
    return `<div class="field"><label for="${id}">${esc(label)}${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</label>${input}</div>`;
  };

  const listControls = (list, i, len) => `
    <span class="ctrl">
      <button type="button" class="icon-btn" data-action="up" data-list="${list}" data-i="${i}" aria-label="Move up"${i === 0 ? ' disabled' : ''}>↑</button>
      <button type="button" class="icon-btn" data-action="down" data-list="${list}" data-i="${i}" aria-label="Move down"${i === len - 1 ? ' disabled' : ''}>↓</button>
      <span class="edit">Edit</span>
    </span>`;

  const card = (list, i, len, summary, body, delLabel) => `
    <details class="card" data-list="${list}" data-i="${i}"${open[list] === i ? ' open' : ''}>
      <summary>${summary}${listControls(list, i, len)}</summary>
      <div class="card-body">${body}
        <div class="card-foot"><button type="button" class="btn btn-danger btn-sm" data-action="delete" data-list="${list}" data-i="${i}">${esc(delLabel)}</button></div>
      </div>
    </details>`;

  const singlePhoto = (label, path, name, tall = false) => {
    const v = getPath(path);
    return `<div class="field"><span class="lbl">${esc(label)}</span>
      <div class="single-photo">
        ${v ? `<img src="${esc(src(v))}" alt="" class="${tall ? 'tall' : ''}" />` : '<span class="muted small">No photo yet</span>'}
        <button type="button" class="btn btn-line btn-sm" data-action="set-photo" data-path="${path}" data-name="${esc(name)}">${v ? 'Replace photo' : 'Upload photo'}</button>
        ${v ? `<button type="button" class="link-btn" data-action="clear-photo" data-path="${path}">Remove</button>` : ''}
      </div></div>`;
  };

  // ── Views ──
  const VIEWS = {
    start() {
      const p = data.projects.projects || [], s = data.investment.spaces || [], t = data.team.members || [];
      const enq = enquiries ? enquiries.filter(e => !doneSet().has(e.id)).length : null;
      const tile = (v, h, d, n) => `<a class="tile" href="#${v}" data-nav="${v}"><h2>${h}</h2><p>${d}</p>${n ? `<span class="n">${n}</span>` : ''}</a>`;
      return `
        <div class="head"><div><h1>What would you like to update?</h1><p>Make your changes, then press <b>Publish to website</b> at the bottom of the screen. Nothing changes on the website until you publish.</p></div></div>
        <div class="tiles">
          ${tile('enquiries', 'Enquiries', 'Messages sent from the contact and reservation forms.', enq == null ? '' : enq ? `${plural(enq, 'new enquiry').replace('enquirys', 'enquiries')}` : 'No new enquiries')}
          ${tile('projects', 'Projects', 'Add a finished or ongoing project, its photos and description.', plural(p.length, 'project'))}
          ${tile('investment', 'Investment units', 'Units available, rent, lease prices and flyers for Surulere.', `${s.reduce((a, x) => a + (+x.units || 0), 0)} units listed`)}
          ${tile('team', 'Team', 'Directors and operations staff on the About page.', `${t.length} ${t.length === 1 ? 'person' : 'people'}`)}
          ${tile('pages', 'Page text', 'Headlines and paragraphs on the Home, About and Services pages.', '')}
          ${tile('company', 'Contact and bank details', 'Phone, email, office address and account numbers.', '')}
        </div>
        <div class="steps-how"><h2>How it works</h2>
          <ol><li>Open a section and change what you need. Your work is saved in this browser as you type.</li>
          <li>Press <b>Publish to website</b>. The site updates about a minute later.</li>
          <li>Changed your mind before publishing? Press <b>Discard changes</b>.</li></ol>
        </div>`;
    },

    projects() {
      const list = data.projects.projects ||= [];
      return `
        <div class="head"><div><h1>Projects</h1><p>The first three appear on the home page. Use the arrows to change the order.</p></div>
          <button type="button" class="btn btn-primary" data-action="add" data-list="projects.projects">Add a project</button></div>
        ${list.length ? list.map((p, i) => card('projects.projects', i, list.length,
          `${p.images?.[0] ? `<img class="thumb" src="${esc(src(p.images[0]))}" alt="" />` : '<span class="thumb"></span>'}
           <span><span class="t" data-mirror-of="projects.projects.${i}.title">${esc(p.title || 'Untitled project')}</span><span class="m">${p.status === 'completed' ? 'Completed' : 'Ongoing or proposed'} · ${esc(p.location || 'No location')} · ${plural((p.images || []).length, 'photo')}</span></span>`,
          `${field('Project name', `projects.projects.${i}.title`, { mirror: true })}
           <div class="field"><span class="lbl">Status</span><div class="checks">
             ${[['completed', 'Completed'], ['ongoing', 'Ongoing or proposed']].map(([v, l]) => `<label class="check"><input type="radio" name="st-${i}" data-k="projects.projects.${i}.status" value="${v}"${p.status === v ? ' checked' : ''} /> ${l}</label>`).join('')}
           </div></div>
           <div class="field"><span class="lbl">Type <span class="hint">Used by the filter buttons on the Projects page. Tick all that apply.</span></span><div class="checks">
             ${CATS.map(c => `<label class="check"><input type="checkbox" data-cat="${i}" value="${c}"${(p.category || []).includes(c) ? ' checked' : ''} /> ${cap(c)}</label>`).join('')}
           </div></div>
           <div class="row">${field('Location', `projects.projects.${i}.location`, { hint: 'e.g. Ikorodu, Lagos' })}${field('Year or stage', `projects.projects.${i}.year`, { hint: 'e.g. 2024–2025, or Design + Build' })}</div>
           ${field('Description', `projects.projects.${i}.description`, { rows: 4, hint: 'One or two sentences about the work you did.' })}
           <div class="field"><span class="lbl">Photos <span class="hint">The first photo is the cover. Large photos are resized for you.</span></span>
             <div class="photos">
               ${(p.images || []).map((img, k, arr) => `<div class="photo"><img src="${esc(src(img))}" alt="" loading="lazy" />
                 <div class="bar">${k === 0 ? '<span class="cover">Cover</span>' : `<button type="button" class="icon-btn" data-action="photo-move" data-i="${i}" data-k="${k}" data-d="-1" aria-label="Move photo left">←</button>`}
                 ${k < arr.length - 1 ? `<button type="button" class="icon-btn" data-action="photo-move" data-i="${i}" data-k="${k}" data-d="1" aria-label="Move photo right">→</button>` : '<span></span>'}
                 <button type="button" class="icon-btn" data-action="photo-del" data-i="${i}" data-k="${k}" aria-label="Remove photo">×</button></div></div>`).join('')}
               <button type="button" class="add-photo" data-action="photo-add" data-i="${i}">+ Add photos</button>
             </div></div>`,
          'Delete this project')).join('') : '<p class="empty">No projects yet. Press “Add a project”.</p>'}`;
    },

    investment() {
      const inv = data.investment;
      const spaces = inv.spaces ||= [], flyers = inv.flyers ||= [], tiers = inv.tiers ||= [];
      const years = tierYears();
      return `
        <div class="head"><div><h1>Investment units</h1><p>The Surulere building on the Investment page. Prices are in millions of naira.</p></div></div>
        <section class="panel"><h2>Headline figures</h2>
          <div class="row">${field('Projected return a year (%)', 'investment.roi_percent', { type: 'number', hint: 'Shown on the home page.' })}</div>
          <div class="field"><span class="lbl">Lease lengths <span class="hint">The three options on the calculator and price tables.</span></span>
            <div class="scroll"><table class="price-grid"><thead><tr><th>Option</th><th>Years</th><th>Total return over (%)</th></tr></thead><tbody>
            ${tiers.map((t, k) => `<tr><th>${k + 1}</th><td><input type="number" min="1" inputmode="numeric" data-tier="${k}" data-part="years" value="${esc(years[k])}" aria-label="Lease option ${k + 1} years" /></td><td><input type="number" min="0" inputmode="numeric" data-tier="${k}" data-part="roi" value="${esc(t.roi ?? '')}" aria-label="Lease option ${k + 1} return" /></td></tr>`).join('')}
            </tbody></table></div></div>
        </section>

        <div class="group-title"><h2>Units</h2><button type="button" class="btn btn-line btn-sm" data-action="add" data-list="investment.spaces">Add a unit type</button></div>
        ${spaces.map((s, i) => {
          const [lo, hi] = rentParts(s.rent);
          return card('investment.spaces', i, spaces.length,
            `${s.image ? `<img class="thumb" src="${esc(src(s.image))}" alt="" />` : '<span class="thumb"></span>'}
             <span><span class="t" data-mirror-of="investment.spaces.${i}.name">${esc(s.name || 'Untitled unit')}</span><span class="m">${plural(+s.units || 0, 'unit')} available · rent ${esc(s.rent || 'not set')}</span></span>`,
            `<div class="row">${field('Unit name', `investment.spaces.${i}.name`, { mirror: true, hint: 'e.g. Mini Flat (1 Bedroom)' })}${field('Units available', `investment.spaces.${i}.units`, { type: 'number', hint: 'Set to 0 when sold out.' })}</div>
             <div class="field"><span class="lbl">Rent a year, per unit</span><div class="row">
               <div class="money"><input type="number" min="0" step="0.1" inputmode="decimal" data-rent="${i}" data-part="lo" value="${esc(lo)}" aria-label="Rent from" /></div>
               <div class="money"><input type="number" min="0" step="0.1" inputmode="decimal" data-rent="${i}" data-part="hi" value="${esc(hi)}" aria-label="Rent to" /></div>
             </div><span class="hint">From and to. Use the same number twice for a fixed rent.</span></div>
             <div class="field"><span class="lbl">Lease prices, per unit</span><div class="scroll"><table class="price-grid">
               <thead><tr><th>Lease</th>${PLANS.map(p => `<th>${p}</th>`).join('')}</tr></thead>
               <tbody>${years.map((y, t) => `<tr><th>${y} years</th>${PLANS.map((p, pi) => `<td><div class="money"><input type="number" min="0" step="0.5" inputmode="decimal" data-price="${i},${t},${pi}" value="${esc(priceCell(s, t, pi))}" aria-label="${y} years, ${p}" /></div></td>`).join('')}</tr>`).join('')}</tbody>
             </table></div></div>
             ${singlePhoto('Flyer for this unit', `investment.spaces.${i}.image`, s.name || 'unit', true)}`,
            'Delete this unit type');
        }).join('')}

        <div class="group-title"><h2>Flyers</h2><button type="button" class="btn btn-line btn-sm" data-action="add" data-list="investment.flyers">Add a flyer</button></div>
        ${flyers.map((f, i) => card('investment.flyers', i, flyers.length,
          `${f.image ? `<img class="thumb" src="${esc(src(f.image))}" alt="" />` : '<span class="thumb"></span>'}
           <span><span class="t" data-mirror-of="investment.flyers.${i}.title">${esc(f.title || 'Untitled flyer')}</span><span class="m">${f.visible === false ? 'Hidden from the website' : 'Shown on the website'}</span></span>`,
          `${field('Title', `investment.flyers.${i}.title`, { mirror: true })}
           ${field('Short description', `investment.flyers.${i}.description`, { rows: 2 })}
           ${singlePhoto('Flyer image', `investment.flyers.${i}.image`, f.title || 'flyer', true)}
           <div class="field"><label class="check"><input type="checkbox" data-k="investment.flyers.${i}.visible" data-t="bool"${f.visible !== false ? ' checked' : ''} /> Show this flyer on the website</label></div>`,
          'Delete this flyer')).join('') || '<p class="empty">No flyers yet.</p>'}`;
    },

    team() {
      const list = data.team.members ||= [];
      const group = (dept, title) => {
        const idx = list.map((m, i) => [m, i]).filter(([m]) => (m.department === 'board') === (dept === 'board'));
        return `<div class="group-title"><h2>${title}</h2><button type="button" class="btn btn-line btn-sm" data-action="add-member" data-dept="${dept}">Add a person</button></div>
          ${idx.map(([mem, i], pos) => `
            <details class="card" data-list="team.members" data-i="${i}"${open['team.members'] === i ? ' open' : ''}>
              <summary>${mem.photo ? `<img class="thumb" src="${esc(src(mem.photo))}" alt="" />` : `<span class="mono">${esc(initials(mem))}</span>`}
                <span><span class="t" data-mirror-of="team.members.${i}.name">${esc(mem.name || 'New person')}</span><span class="m">${esc(mem.role || 'No role yet')}</span></span>
                <span class="ctrl">
                  <button type="button" class="icon-btn" data-action="member-move" data-i="${i}" data-d="-1" aria-label="Move up"${pos === 0 ? ' disabled' : ''}>↑</button>
                  <button type="button" class="icon-btn" data-action="member-move" data-i="${i}" data-d="1" aria-label="Move down"${pos === idx.length - 1 ? ' disabled' : ''}>↓</button>
                  <span class="edit">Edit</span></span></summary>
              <div class="card-body">
                <div class="row">${field('Full name', `team.members.${i}.name`, { mirror: true, hint: 'Include titles, e.g. Engr. or Arc.' })}${field('Role', `team.members.${i}.role`)}</div>
                <div class="row"><div class="field"><label for="dept-${i}">Group</label><select id="dept-${i}" data-k="team.members.${i}.department" data-rerender>
                  <option value="board"${mem.department === 'board' ? ' selected' : ''}>Board of directors</option>
                  <option value="operations"${mem.department !== 'board' ? ' selected' : ''}>Operations team</option></select></div>
                  ${field('Qualifications', `team.members.${i}.qualifications`, { hint: 'Optional, e.g. B.Arch, MNIA' })}</div>
                ${field('Short bio', `team.members.${i}.bio`, { rows: 3, hint: 'Optional. Shown for directors.' })}
                ${singlePhoto('Photo (optional)', `team.members.${i}.photo`, mem.name || 'team')}
                <div class="card-foot"><button type="button" class="btn btn-danger btn-sm" data-action="delete" data-list="team.members" data-i="${i}">Remove this person</button></div>
              </div>
            </details>`).join('') || '<p class="empty">Nobody in this group yet.</p>'}`;
      };
      return `<div class="head"><div><h1>Team</h1><p>Shown on the About page, in this order.</p></div></div>
        ${group('board', 'Board of directors')}${group('operations', 'Operations team')}`;
    },

    pages() {
      const svc = data.services;
      svc.services ||= []; svc.lifecycle ||= [];
      return `
        <div class="head"><div><h1>Page text</h1><p>Headlines and paragraphs on the website pages.</p></div></div>
        <section class="panel"><h2>Home page</h2>
          ${field('Main headline', 'home.hero_headline', { hint: 'The large words over the photo at the top.' })}
          ${field('Introduction', 'home.hero_subtext', { rows: 3 })}
        </section>
        <section class="panel"><h2>About page</h2>
          ${field('Paragraph 1', 'about.story_p1', { rows: 3 })}
          ${field('Paragraph 2', 'about.story_p2', { rows: 3 })}
          ${field('Paragraph 3', 'about.story_p3', { rows: 4 })}
        </section>
        <section class="panel"><h2>Services page</h2>
          <div class="row">${field('Page title', 'services.page_title')}${field('Services heading', 'services.section_title')}</div>
          <div class="row">${field('Page introduction', 'services.page_intro', { rows: 2 })}${field('Services introduction', 'services.section_intro', { rows: 2 })}</div>
        </section>
        <div class="group-title"><h2>Services</h2><button type="button" class="btn btn-line btn-sm" data-action="add" data-list="services.services">Add a service</button></div>
        ${svc.services.map((s, i) => card('services.services', i, svc.services.length,
          `<span class="mono">${i + 1}</span><span><span class="t" data-mirror-of="services.services.${i}.title">${esc(s.title || 'New service')}</span><span class="m">${plural((s.items || []).length, 'point')}</span></span>`,
          `${field('Service name', `services.services.${i}.title`, { mirror: true })}
           <div class="field"><label for="items-${i}">What it includes <span class="hint">One point per line.</span></label><textarea id="items-${i}" class="tall" data-k="services.services.${i}.items" data-t="lines">${esc((s.items || []).join('\n'))}</textarea></div>`,
          'Delete this service')).join('')}
        <section class="panel"><h2>Project stages</h2><p class="muted">Shown on the Home and Services pages.</p>
          <div class="row">${field('Heading', 'services.methodology_title')}${field('Introduction', 'services.methodology_intro', { rows: 2 })}</div>
        </section>
        <div class="group-title"><h2>Stages</h2><button type="button" class="btn btn-line btn-sm" data-action="add" data-list="services.lifecycle">Add a stage</button></div>
        ${svc.lifecycle.map((s, i) => card('services.lifecycle', i, svc.lifecycle.length,
          `<span class="mono">${i + 1}</span><span><span class="t" data-mirror-of="services.lifecycle.${i}.title">${esc(s.title || 'New stage')}</span><span class="m">${esc((s.description || '').slice(0, 80))}</span></span>`,
          `${field('Stage name', `services.lifecycle.${i}.title`, { mirror: true })}${field('Description', `services.lifecycle.${i}.description`, { rows: 3 })}`,
          'Delete this stage')).join('')}`;
    },

    company() {
      return `
        <div class="head"><div><h1>Contact and bank details</h1><p>Shown in the footer of every page and on the Contact page.</p></div></div>
        <section class="panel"><h2>Contact</h2>
          <div class="row">${field('Phone number', 'company.phone', { type: 'tel', hint: 'Also used for the WhatsApp button.' })}${field('Email address', 'company.email', { type: 'email' })}</div>
          ${field('Office address', 'company.address', { rows: 3, hint: 'Each line here becomes a line on the website.' })}
        </section>
        <section class="panel"><h2>Company</h2>
          <div class="row">${field('Company name', 'company.name')}${field('CAC registration number', 'company.rc', { hint: 'e.g. RC 1492175' })}</div>
        </section>
        <section class="panel"><h2>Bank accounts</h2><p class="muted">Check these carefully before publishing. Clients may pay into them.</p>
          <div class="row">${field('FCMB account number', 'company.fcmb', { hint: 'First City Monument Bank' })}${field('GTBank account number', 'company.gtb', { hint: 'Guaranty Trust Bank' })}</div>
        </section>`;
    },

    enquiries() {
      const head = `<div class="head"><div><h1>Enquiries</h1><p>Sent from the Contact page and the investment reservation form. Mark each one as handled once you have replied.</p></div>
        <button type="button" class="btn btn-line" data-action="refresh-enq">Refresh</button></div>`;
      if (!session.enquiries) return head + '<p class="empty">Enquiries are not connected yet. Ask your web developer to add the Netlify token. Until then, enquiries arrive by email from Netlify.</p>';
      if (!enquiries) return head + '<p class="empty">Loading enquiries…</p>';
      const done = doneSet();
      const shown = enquiries.filter(e => enqFilter === 'all' || !done.has(e.id));
      const nNew = enquiries.filter(e => !done.has(e.id)).length;
      return head + `
        <div class="filters" role="group" aria-label="Show">
          <button type="button" class="chip" data-action="enq-filter" data-f="new" aria-pressed="${enqFilter === 'new'}">New (${nNew})</button>
          <button type="button" class="chip" data-action="enq-filter" data-f="all" aria-pressed="${enqFilter === 'all'}">All (${enquiries.length})</button>
        </div>
        ${shown.map(enqCard).join('') || `<p class="empty">${enqFilter === 'new' ? 'No new enquiries. Well done.' : 'No enquiries yet.'}</p>`}`;
    }
  };

  // ── Enquiries ──
  const doneSet = () => { try { return new Set(JSON.parse(localStorage.getItem(DONE_KEY) || '[]')); } catch { return new Set(); } };
  const intl = (p) => String(p || '').replace(/[^\d+]/g, '').replace(/^0/, '+234');

  function enqCard(e) {
    const d = e.data || {};
    const name = d.name || d.fullname || 'No name given';
    const isRes = e.form === 'investment-reservation';
    const facts = isRes
      ? [['Unit', d.space_interest], ['Lease', d.lease_term], ['Phone', d.phone], ['Email', d.email]]
      : [['Service', d.service], ['Budget', d.budget], ['Site', d.location], ['Phone', d.phone], ['Email', d.email]];
    const done = doneSet().has(e.id);
    const tel = intl(d.phone);
    return `<article class="enq${done ? ' done' : ''}">
      <div class="enq-top"><h3>${esc(name)}</h3><span class="muted small">${isRes ? 'Investment reservation' : 'Project enquiry'} · ${esc(new Date(e.date).toLocaleString())}</span></div>
      <dl>${facts.filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${d.message ? `<p class="msg">${esc(d.message)}</p>` : ''}
      <div class="acts">
        ${tel ? `<a class="btn btn-primary btn-sm" href="tel:${esc(tel)}">Call</a><a class="btn btn-line btn-sm" href="https://wa.me/${esc(tel.replace('+', ''))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        ${d.email ? `<a class="btn btn-line btn-sm" href="mailto:${esc(d.email)}?subject=${encodeURIComponent('Your enquiry to Havilah Image Developments')}">Email</a>` : ''}
        <button type="button" class="btn btn-line btn-sm" data-action="enq-done" data-id="${esc(e.id)}">${done ? 'Mark as new' : 'Mark as handled'}</button>
        <button type="button" class="link-btn" data-action="enq-delete" data-id="${esc(e.id)}">Delete (spam)</button>
      </div></article>`;
  }

  async function loadEnquiries(quiet = false) {
    if (!session.enquiries) return;
    try {
      const r = await api('/enquiries');
      enquiries = r.enquiries || [];
      const n = enquiries.filter(e => !doneSet().has(e.id)).length;
      $('#enq-count').textContent = n;
      $('#enq-count').hidden = !n;
      if (view === 'enquiries' || view === 'start') render();
    } catch (err) {
      if (!quiet) toast(err.message, true);
    }
  }

  // ── Helpers for lists ──
  const TEMPLATES = {
    'projects.projects': () => ({ title: '', status: 'ongoing', category: ['residential'], location: '', year: '', description: '', images: [] }),
    'investment.spaces': () => ({ name: '', image: '', units: 1, rent: '', prices: ['', '', ''], years: '16 – 20 Years' }),
    'investment.flyers': () => ({ title: '', description: '', image: '', featured: false, visible: true }),
    'services.services': () => ({ title: '', items: [] }),
    'services.lifecycle': () => ({ title: '', description: '' })
  };
  const initials = (mem) => mem.initials || String(mem.name || '?').replace(/^(Arc|Engr|Mrs|Mr|Miss|Ms|Dr|Q\.S|Builder)\.?\s+/i, '').split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase();

  function normaliseTeam() {
    const list = data.team.members || [];
    let b = 0, o = 0;
    list.forEach(mem => { mem.order = mem.department === 'board' ? ++b : ++o; });
  }

  function itemName(list, i) {
    const it = getPath(list)[i] || {};
    return it.title || it.name || 'this item';
  }

  // ── Events ──
  const view$ = $('#view');

  view$.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.k) {
      let v = el.value;
      if (el.dataset.t === 'num') v = v === '' ? '' : +v;
      if (el.dataset.t === 'lines') v = v.split('\n').map(s => s.trim()).filter(Boolean);
      if (el.dataset.t === 'bool') v = el.checked;
      if (el.type === 'radio' && !el.checked) return;
      setPath(el.dataset.k, v);
      if (/^team\.members\.\d+\.name$/.test(el.dataset.k)) delete getPath(el.dataset.k.replace(/\.name$/, '')).initials;
      if (el.hasAttribute('data-mirror')) document.querySelectorAll(`[data-mirror-of="${el.dataset.k}"]`).forEach(s => { s.textContent = v || 'Untitled'; });
      if (el.hasAttribute('data-rerender')) { normaliseTeam(); render(); }
    } else if (el.dataset.cat) {
      const p = data.projects.projects[+el.dataset.cat];
      p.category = CATS.filter(c => view$.querySelector(`[data-cat="${el.dataset.cat}"][value="${c}"]`).checked);
    } else if (el.dataset.rent) {
      const s = data.investment.spaces[+el.dataset.rent];
      const lo = num(view$.querySelector(`[data-rent="${el.dataset.rent}"][data-part="lo"]`).value);
      const hi = num(view$.querySelector(`[data-rent="${el.dataset.rent}"][data-part="hi"]`).value);
      s.rent = rentString(lo, hi);
    } else if (el.dataset.price) {
      const [i, t] = el.dataset.price.split(',').map(Number);
      const s = data.investment.spaces[i];
      s.prices ||= [];
      while (s.prices.length < tierYears().length) s.prices.push('');
      const cells = PLANS.map((_, p) => num(view$.querySelector(`[data-price="${i},${t},${p}"]`).value));
      s.prices[t] = cells.every(c => c === '') ? '' : cells.map(m).join(' / ');
    } else if (el.dataset.tier) {
      const t = data.investment.tiers[+el.dataset.tier];
      if (el.dataset.part === 'years') t.label = el.value ? `${parseInt(el.value, 10)}-Year Lease` : '';
      else t.roi = el.value === '' ? '' : +el.value;
    } else return;
    touched();
  });
  view$.addEventListener('change', (e) => { if (e.target.dataset.tier && e.target.dataset.part === 'years') render(); });

  view$.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.matches?.('details.card')) return;
    if (d.open) open[d.dataset.list] = +d.dataset.i;
    else if (open[d.dataset.list] === +d.dataset.i) delete open[d.dataset.list];
  }, true);

  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) { e.preventDefault(); go(nav.dataset.nav); return; }
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const a = b.dataset.action, list = b.dataset.list, i = +b.dataset.i;
    if (b.closest('summary')) e.preventDefault();

    if (a === 'publish') return publish();
    if (a === 'discard') return discard();
    if (a === 'logout') {
      api('/logout', { method: 'POST' }).catch(() => {}).finally(() => showLogin(changed().length ? 'Signed out. Your unpublished changes are kept in this browser.' : 'Signed out.'));
      return;
    }
    if (a === 'add') {
      const arr = getPath(list);
      const top = list === 'projects.projects';
      top ? arr.unshift(TEMPLATES[list]()) : arr.push(TEMPLATES[list]());
      open[list] = top ? 0 : arr.length - 1;
      touched(); render();
      const card = view$.querySelector(`details[data-list="${list}"][data-i="${open[list]}"]`);
      card?.scrollIntoView({ block: 'center' });
      card?.querySelector('input,textarea')?.focus();
      return;
    }
    if (a === 'add-member') {
      const arr = data.team.members;
      arr.push({ name: '', role: '', department: b.dataset.dept, qualifications: '', bio: '', order: 99 });
      normaliseTeam();
      open['team.members'] = arr.length - 1;
      touched(); render();
      view$.querySelector(`details[data-list="team.members"][data-i="${arr.length - 1}"]`)?.scrollIntoView({ block: 'center' });
      return;
    }
    if (a === 'up' || a === 'down') {
      const arr = getPath(list), j = a === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      if (open[list] === i) open[list] = j; else if (open[list] === j) open[list] = i;
      touched(); render();
      return;
    }
    if (a === 'member-move') {
      const arr = data.team.members, dept = arr[i].department === 'board';
      const same = arr.map((mm, k) => k).filter(k => (arr[k].department === 'board') === dept);
      const pos = same.indexOf(i), j = same[pos + +b.dataset.d];
      if (j == null) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      if (open['team.members'] === i) open['team.members'] = j;
      normaliseTeam(); touched(); render();
      return;
    }
    if (a === 'delete') {
      if (!confirm(`Delete “${itemName(list, i)}”? You can still discard this before publishing.`)) return;
      getPath(list).splice(i, 1);
      delete open[list];
      if (list === 'team.members') normaliseTeam();
      touched(); render();
      return;
    }
    if (a === 'photo-add') {
      const p = data.projects.projects[i];
      pickPhoto({ multiple: true, name: p.title || 'project', done: (path) => { (p.images ||= []).push(path); } });
      return;
    }
    if (a === 'photo-move') {
      const imgs = data.projects.projects[i].images, k = +b.dataset.k, j = k + +b.dataset.d;
      [imgs[k], imgs[j]] = [imgs[j], imgs[k]];
      touched(); render();
      return;
    }
    if (a === 'photo-del') {
      if (!confirm('Remove this photo from the project?')) return;
      data.projects.projects[i].images.splice(+b.dataset.k, 1);
      touched(); render();
      return;
    }
    if (a === 'set-photo') {
      const path = b.dataset.path;
      pickPhoto({ name: b.dataset.name, done: (p) => setPath(path, p) });
      return;
    }
    if (a === 'clear-photo') {
      setPath(b.dataset.path, '');
      touched(); render();
      return;
    }
    if (a === 'refresh-enq') { enquiries = null; render(); loadEnquiries(); return; }
    if (a === 'enq-filter') { enqFilter = b.dataset.f; render(); return; }
    if (a === 'enq-done') {
      const s = doneSet();
      s.has(b.dataset.id) ? s.delete(b.dataset.id) : s.add(b.dataset.id);
      localStorage.setItem(DONE_KEY, JSON.stringify([...s]));
      const n = enquiries.filter(x => !s.has(x.id)).length;
      $('#enq-count').textContent = n; $('#enq-count').hidden = !n;
      render();
      return;
    }
    if (a === 'enq-delete') {
      if (!confirm('Delete this enquiry permanently? Only do this for spam. It cannot be undone.')) return;
      api(`/enquiries?id=${encodeURIComponent(b.dataset.id)}`, { method: 'DELETE' })
        .then(() => { enquiries = enquiries.filter(x => x.id !== b.dataset.id); render(); toast('Enquiry deleted.'); })
        .catch(err => toast(err.message, true));
    }
  });

  // Ctrl/Cmd+S publishes
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && !$('#app').hidden) { e.preventDefault(); publish(); }
  });

  boot();
}
