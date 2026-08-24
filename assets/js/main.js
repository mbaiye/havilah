// Havilah Image Developments Ltd - Main JS

// Shared company details are maintained through the CMS Company Info entry.
fetch('_data/company.json')
  .then((response) => response.json())
  .then((company) => {
    if (company.phone) {
      document.querySelectorAll('a[href^="tel:"]').forEach((link) => {
        link.href = `tel:${company.phone}`;
        if (/\d/.test(link.textContent)) link.textContent = company.phone;
      });
    }
    if (company.email) {
      document.querySelectorAll('a[href^="mailto:"]').forEach((link) => {
        link.href = `mailto:${company.email}`;
        if (link.textContent.includes('@')) link.textContent = company.email;
      });
    }
    if (company.address) {
      const address = company.address.split('\n').join('<br>');
      document.querySelectorAll('.footer p').forEach((paragraph) => {
        if (paragraph.textContent.includes('Ijaoye Street')) paragraph.innerHTML = address;
      });
    }
  })
  .catch(() => {});

// ── Mobile nav toggle ──
const hamburger = document.querySelector('.hamburger');
const navLinks = document.querySelector('.nav-links');

if (hamburger && navLinks) {
  hamburger.addEventListener('click', () => {
    navLinks.classList.toggle('open');
  });

  // Close nav on link click
  navLinks.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => navLinks.classList.remove('open'));
  });
}

// ── Active nav link highlight ──
const currentPage = location.pathname.split('/').pop() || 'index.html';
document.querySelectorAll('.nav-links a').forEach(a => {
  const href = a.getAttribute('href');
  if (href === currentPage || (currentPage === '' && href === 'index.html')) {
    a.classList.add('active');
  }
});

// ── Scroll-reveal animation ──
const revealEls = document.querySelectorAll('[data-reveal]');
if (revealEls.length) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  revealEls.forEach(el => observer.observe(el));
}

// ── Counter animation ──
function animateCount(el) {
  const target = parseInt(el.dataset.count, 10);
  const suffix = el.dataset.suffix || '';
  const duration = 1500;
  const step = target / (duration / 16);
  let current = 0;
  const timer = setInterval(() => {
    current += step;
    if (current >= target) {
      el.textContent = target + suffix;
      clearInterval(timer);
    } else {
      el.textContent = Math.floor(current) + suffix;
    }
  }, 16);
}

const countEls = document.querySelectorAll('[data-count]');
if (countEls.length) {
  const countObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateCount(entry.target);
        countObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.5 });
  countEls.forEach(el => countObserver.observe(el));
}

// ── Contact form success message ──
const params = new URLSearchParams(location.search);
if (params.get('success') === '1') {
  const msg = document.getElementById('form-success');
  if (msg) msg.style.display = 'block';
}
