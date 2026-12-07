/**
 * Havilah Image Developments Ltd
 * Shared site scripts: navigation, CMS data binding, gallery lightbox, lead capture.
 */

// Escape CMS text before it joins an HTML string.
window.esc = (v) => String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));

document.addEventListener('DOMContentLoaded', () => {
  initNavbar();
  initGlobalData();
  initLightbox();
  initFormTracking();
});

// ── Navigation ──
function initNavbar() {
  const btn = document.querySelector('.hamburger');
  const menu = document.querySelector('.nav-menu');
  if (btn && menu) {
    const set = (open) => {
      btn.classList.toggle('open', open);
      menu.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
      document.body.style.overflow = open ? 'hidden' : '';
    };
    btn.addEventListener('click', () => set(!menu.classList.contains('open')));
    menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => set(false)));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') set(false); });
    window.matchMedia('(min-width: 941px)').addEventListener('change', e => { if (e.matches) set(false); });
  }

  const page = location.pathname.split('/').pop().replace(/\.html$/, '') || 'index';
  document.querySelectorAll('.nav-link').forEach(link => {
    const href = (link.getAttribute('href') || '').replace(/\.html$/, '');
    if (href === page) { link.classList.add('active'); link.setAttribute('aria-current', 'page'); }
  });
}

// ── Company details from the CMS (phone, email, address, RC, bank) ──
async function initGlobalData() {
  if (!window.HavilahDataStore) return;
  try {
    const c = await window.HavilahDataStore.getCollection('company');
    if (!c) return;
    const intl = (p) => String(p).replace(/\s+/g, '').replace(/^0/, '+234');
    if (c.phone) {
      document.querySelectorAll('[data-bind-phone]').forEach(el => {
        if (el.tagName === 'A') el.href = `tel:${intl(c.phone)}`;
        el.textContent = c.phone;
      });
      document.querySelectorAll('[data-bind-whatsapp]').forEach(el => {
        el.href = `https://wa.me/${intl(c.phone).replace('+', '')}?text=${encodeURIComponent('Hello Havilah Image Developments, I would like to enquire about your services.')}`;
      });
    }
    if (c.email) {
      document.querySelectorAll('[data-bind-email]').forEach(el => {
        if (el.tagName === 'A') el.href = `mailto:${c.email}`;
        el.textContent = c.email;
      });
    }
    if (c.address) {
      document.querySelectorAll('[data-bind-address]').forEach(el => {
        el.innerHTML = c.address.split('\n').map(window.esc).join('<br>');
      });
    }
    const simple = { rc: '[data-bind-rc]', fcmb: '[data-bind-fcmb]', gtb: '[data-bind-gtb]' };
    Object.entries(simple).forEach(([k, sel]) => {
      if (c[k]) document.querySelectorAll(sel).forEach(el => { el.textContent = c[k]; });
    });
  } catch (err) {
    console.warn('Company data binding failed:', err);
  }
}

// ── Lightbox: openLightbox(src, caption, sub, gallery?) ──
function initLightbox() {
  const modal = document.createElement('div');
  modal.id = 'global-lightbox-modal';
  modal.className = 'modal-backdrop';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Image viewer');
  modal.innerHTML = `
    <div class="lightbox-box">
      <button class="modal-close-btn" type="button" aria-label="Close">&times;</button>
      <img id="lightbox-img" src="" alt="" />
      <button class="lb-nav lb-prev" type="button" aria-label="Previous image">&#8592;</button>
      <button class="lb-nav lb-next" type="button" aria-label="Next image">&#8594;</button>
      <div class="lightbox-cap"><b id="lightbox-caption"></b><span id="lightbox-sub"></span></div>
    </div>`;
  document.body.appendChild(modal);

  const img = modal.querySelector('#lightbox-img');
  const cap = modal.querySelector('#lightbox-caption');
  const sub = modal.querySelector('#lightbox-sub');
  const prev = modal.querySelector('.lb-prev');
  const next = modal.querySelector('.lb-next');
  let gallery = [], idx = 0, title = '', subtitle = '', opener = null;

  const show = () => {
    img.src = gallery[idx];
    img.alt = title;
    cap.textContent = title;
    sub.textContent = gallery.length > 1 ? `${subtitle ? subtitle + ', ' : ''}photo ${idx + 1} of ${gallery.length}` : subtitle;
    prev.hidden = next.hidden = gallery.length < 2;
  };
  const close = () => { modal.classList.remove('active'); opener?.focus?.(); };
  const step = (d) => { idx = (idx + d + gallery.length) % gallery.length; show(); };

  modal.querySelector('.modal-close-btn').addEventListener('click', close);
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  document.addEventListener('keydown', e => {
    if (!modal.classList.contains('active')) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });

  window.openLightbox = (src, caption = '', subText = '', list) => {
    gallery = Array.isArray(list) && list.length ? list : [src];
    idx = Math.max(0, gallery.indexOf(src));
    title = caption; subtitle = subText; opener = document.activeElement;
    show();
    modal.classList.add('active');
    modal.querySelector('.modal-close-btn').focus();
  };
}

// ── Form success message (Netlify Forms stores the enquiry; the admin reads it from there) ──
function initFormTracking() {
  const q = new URLSearchParams(location.search);
  if (q.get('success') === '1' || q.get('submitted') === 'true') {
    const el = document.getElementById('form-success');
    if (el) { el.style.display = 'block'; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }
}

// ── Project cards (home + projects page) ──
window.HavilahProjects = (() => {
  let list = [];
  const imgs = (p) => (p.images || []).filter(Boolean);
  const card = (p, i, { thumbs = false } = {}) => {
    const g = imgs(p), main = g[0] || 'assets/images/project-banner.jpeg';
    const done = p.status === 'completed';
    const cats = (p.category || []).map(c => c[0].toUpperCase() + c.slice(1)).join(', ');
    return `
      <article class="proj" data-tags="${esc([p.status, ...(p.category || [])].join(' ').toLowerCase())}">
        <button type="button" class="proj-media" data-p="${i}" data-g="0" aria-label="View photos of ${esc(p.title)}">
          <img src="${esc(main)}" alt="${esc(p.title)}" loading="lazy" />
          ${g.length > 1 ? `<span class="proj-count">${g.length} photos</span>` : ''}
        </button>
        <div class="proj-body">
          <div class="proj-meta"><span class="status${done ? '' : ' ongoing'}">${done ? 'Completed' : 'Ongoing or proposed'}</span><span>${esc(cats)}</span></div>
          <h3>${esc(p.title)}</h3>
          <div class="proj-meta"><span>${esc(p.location || 'Nigeria')}</span><span>${esc(p.year || '')}</span></div>
          <p>${esc(p.description || '')}</p>
          ${thumbs && g.length > 1 ? `<div class="proj-thumbs">${g.slice(1, 5).map((src, k) => `<button type="button" data-p="${i}" data-g="${k + 1}" aria-label="${esc(p.title)}, photo ${k + 2}"><img src="${esc(src)}" alt="" loading="lazy" /></button>`).join('')}</div>` : ''}
        </div>
      </article>`;
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p][data-g]');
    if (!b || !list.length) return;
    const p = list[+b.dataset.p]; if (!p) return;
    const g = imgs(p);
    window.openLightbox(g[+b.dataset.g] || g[0], p.title, p.location || '', g);
  });
  return { set: (l) => { list = l || []; }, card };
})();
