/**
 * Havilah Image Developments Ltd
 * Core Interactive Scripts & Global Data Sync
 */

document.addEventListener('DOMContentLoaded', () => {
  initNavbar();
  initGlobalData();
  initScrollAnimations();
  initCounterAnimations();
  initLightboxModal();
  initFormTracking();
});

// ── NAVBAR & MOBILE MENU ──
function initNavbar() {
  const navbar = document.querySelector('.navbar');
  const hamburger = document.querySelector('.hamburger');
  const navMenu = document.querySelector('.nav-menu');

  // Scroll effect
  window.addEventListener('scroll', () => {
    if (window.scrollY > 30) {
      navbar?.classList.add('scrolled');
    } else {
      navbar?.classList.remove('scrolled');
    }
  }, { passive: true });

  // Mobile menu toggle
  if (hamburger && navMenu) {
    hamburger.addEventListener('click', () => {
      hamburger.classList.toggle('open');
      navMenu.classList.toggle('open');
      document.body.style.overflow = navMenu.classList.contains('open') ? 'hidden' : '';
    });

    // Close on navigation link click
    navMenu.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', () => {
        hamburger.classList.remove('open');
        navMenu.classList.remove('open');
        document.body.style.overflow = '';
      });
    });
  }

  // Highlight active page
  const currentPage = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav-link').forEach(link => {
    const href = link.getAttribute('href');
    if (href === currentPage || (currentPage === '' && href === 'index.html')) {
      link.classList.add('active');
    }
  });
}

// ── GLOBAL DATA BINDING (Company Info, Bank Details, RC) ──
async function initGlobalData() {
  if (!window.HavilahDataStore) return;

  try {
    const company = await window.HavilahDataStore.getCollection('company');
    if (!company) return;

    // Phone numbers
    if (company.phone) {
      document.querySelectorAll('[data-bind-phone]').forEach(el => {
        if (el.tagName === 'A') el.href = `tel:${company.phone}`;
        el.textContent = company.phone;
      });
      // Fallback selector
      document.querySelectorAll('a[href^="tel:"]').forEach(link => {
        link.href = `tel:${company.phone}`;
        if (/\d/.test(link.textContent)) link.textContent = company.phone;
      });
    }

    // Email
    if (company.email) {
      document.querySelectorAll('[data-bind-email]').forEach(el => {
        if (el.tagName === 'A') el.href = `mailto:${company.email}`;
        el.textContent = company.email;
      });
      document.querySelectorAll('a[href^="mailto:"]').forEach(link => {
        link.href = `mailto:${company.email}`;
        if (link.textContent.includes('@')) link.textContent = company.email;
      });
    }

    // Address
    if (company.address) {
      const formattedAddress = company.address.split('\n').join('<br>');
      document.querySelectorAll('[data-bind-address]').forEach(el => {
        el.innerHTML = formattedAddress;
      });
    }

    // RC Number
    if (company.rc) {
      document.querySelectorAll('[data-bind-rc]').forEach(el => {
        el.textContent = company.rc;
      });
    }

    // Bank Accounts
    if (company.fcmb) {
      document.querySelectorAll('[data-bind-fcmb]').forEach(el => {
        el.textContent = company.fcmb;
      });
    }
    if (company.gtb) {
      document.querySelectorAll('[data-bind-gtb]').forEach(el => {
        el.textContent = company.gtb;
      });
    }
  } catch (err) {
    console.warn('Error applying global data binding:', err);
  }
}

// ── SCROLL REVEAL OBSERVER ──
function initScrollAnimations() {
  const revealElements = document.querySelectorAll('[data-reveal]');
  if (!revealElements.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });

  revealElements.forEach(el => observer.observe(el));
}

// ── ANIMATED COUNTERS ──
function initCounterAnimations() {
  const countElements = document.querySelectorAll('[data-count]');
  if (!countElements.length) return;

  const countObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const el = entry.target;
        const target = parseInt(el.dataset.count, 10);
        const suffix = el.dataset.suffix || '';
        const prefix = el.dataset.prefix || '';
        const duration = 1600;
        const step = target / (duration / 16);
        let current = 0;

        const timer = setInterval(() => {
          current += step;
          if (current >= target) {
            el.textContent = `${prefix}${target}${suffix}`;
            clearInterval(timer);
          } else {
            el.textContent = `${prefix}${Math.floor(current)}${suffix}`;
          }
        }, 16);

        countObserver.unobserve(el);
      }
    });
  }, { threshold: 0.4 });

  countElements.forEach(el => countObserver.observe(el));
}

// ── GLOBAL IMAGE LIGHTBOX MODAL ──
function initLightboxModal() {
  // Create lightbox container if not exists
  let modal = document.getElementById('global-lightbox-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'global-lightbox-modal';
    modal.className = 'modal-backdrop';
    modal.innerHTML = `
      <div class="modal-content-box" style="padding: 1.5rem; text-align: center; max-width: 850px;">
        <button class="modal-close-btn" aria-label="Close modal">&times;</button>
        <img id="lightbox-img" src="" alt="Enlarged preview" style="max-height: 75vh; width: auto; max-width: 100%; border-radius: 8px; margin: 0 auto; object-fit: contain;" />
        <h4 id="lightbox-caption" style="margin-top: 1rem; color: #fff; font-size: 1.1rem; font-weight: 600;"></h4>
        <p id="lightbox-sub" style="color: #94A3B8; font-size: 0.85rem; margin-top: 0.25rem;"></p>
      </div>
    `;
    document.body.appendChild(modal);

    const closeBtn = modal.querySelector('.modal-close-btn');
    closeBtn.addEventListener('click', () => modal.classList.remove('active'));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.remove('active');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('active')) modal.classList.remove('active');
    });
  }

  window.openLightbox = (src, caption = '', sub = '') => {
    const imgEl = document.getElementById('lightbox-img');
    const capEl = document.getElementById('lightbox-caption');
    const subEl = document.getElementById('lightbox-sub');
    if (imgEl) imgEl.src = src;
    if (capEl) capEl.textContent = caption;
    if (subEl) subEl.textContent = sub;
    modal.classList.add('active');
  };
}

// ── FORM SUBMISSION TRACKING (Saves to Admin Leads Inbox & Supports Netlify Forms) ──
function initFormTracking() {
  const forms = document.querySelectorAll('form[data-track-lead]');
  forms.forEach(form => {
    form.addEventListener('submit', (e) => {
      if (!window.HavilahDataStore) return;

      const formData = new FormData(form);
      const leadData = {
        formName: form.getAttribute('name') || 'General Contact Form',
        name: formData.get('name') || formData.get('fullname') || 'Anonymous Client',
        email: formData.get('email') || '',
        phone: formData.get('phone') || '',
        service: formData.get('service') || formData.get('space_interest') || 'General Inquiry',
        budget: formData.get('budget') || '',
        message: formData.get('message') || formData.get('description') || ''
      };

      window.HavilahDataStore.saveInquiry(leadData);
    });
  });

  // Check URL param for success alert
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('success') === '1' || urlParams.get('submitted') === 'true') {
    const successMsg = document.getElementById('form-success');
    if (successMsg) {
      successMsg.style.display = 'block';
      successMsg.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}
