/**
 * Havilah Image Developments Ltd - Admin Control Center JS
 * Complete visual management for projects, investments, team, company info, and leads.
 */

// State
let currentTab = 'overview';
let editingProjectId = null;
let editingSpaceIdx = null;
let editingMemberIdx = null;

document.addEventListener('DOMContentLoaded', async () => {
  await initSecurityEngine();
  initLockScreen();
  initNavigation();
  initDashboard();
  initInactivityTimer();
});

// ── CRYPTOGRAPHIC SECURITY & AUTH ENGINE ──
const DEFAULT_ADMIN_EMAIL = 'admin@havilah.ng';
const DEFAULT_ADMIN_PASS = 'Havilah@2026!';
const SALT = 'havilah_secure_salt_2026_';

async function hashPassword(password) {
  const enc = new TextEncoder().encode(SALT + password);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function initSecurityEngine() {
  if (!localStorage.getItem('havilah_auth_email')) {
    localStorage.setItem('havilah_auth_email', DEFAULT_ADMIN_EMAIL);
  }
  if (!localStorage.getItem('havilah_auth_pw_hash')) {
    const defaultHash = await hashPassword(DEFAULT_ADMIN_PASS);
    localStorage.setItem('havilah_auth_pw_hash', defaultHash);
  }
}

function isAuthenticated() {
  const sessionToken = sessionStorage.getItem('havilah_admin_authenticated');
  if (sessionToken === 'true') return true;

  const persistentToken = localStorage.getItem('havilah_admin_remember_token');
  const tokenExpiry = parseInt(localStorage.getItem('havilah_admin_token_expiry') || '0', 10);
  if (persistentToken === 'true' && tokenExpiry > Date.now()) {
    return true;
  }
  return false;
}

// ── ADMIN LOGIN SCREEN & BRUTE FORCE PROTECTION ──
function initLockScreen() {
  const overlay = document.getElementById('lock-screen');
  const emailInput = document.getElementById('admin-email-input');
  const pwInput = document.getElementById('admin-pw-input');
  const unlockBtn = document.getElementById('admin-unlock-btn');
  const alertBox = document.getElementById('login-error-alert');
  const rememberCheckbox = document.getElementById('admin-remember-me');
  const togglePwBtn = document.getElementById('toggle-pw-visibility');

  // Check existing authenticated state
  if (isAuthenticated()) {
    if (overlay) overlay.style.display = 'none';
    return;
  }

  // Pre-fill email
  const savedEmail = localStorage.getItem('havilah_auth_email') || DEFAULT_ADMIN_EMAIL;
  if (emailInput) emailInput.value = savedEmail;

  // Toggle show/hide password
  togglePwBtn?.addEventListener('click', () => {
    if (pwInput.type === 'password') {
      pwInput.type = 'text';
      togglePwBtn.textContent = 'Hide';
    } else {
      pwInput.type = 'password';
      togglePwBtn.textContent = 'Show';
    }
  });

  const checkLockout = () => {
    const lockoutUntil = parseInt(localStorage.getItem('havilah_lockout_until') || '0', 10);
    const now = Date.now();
    if (lockoutUntil > now) {
      const remainingSecs = Math.ceil((lockoutUntil - now) / 1000);
      if (alertBox) {
        alertBox.className = 'login-alert-box warning';
        alertBox.innerHTML = `⚠️ <strong>Account temporarily locked.</strong><br>Too many failed attempts. Try again in <strong>${remainingSecs}s</strong>.`;
        alertBox.style.display = 'block';
      }
      if (unlockBtn) unlockBtn.disabled = true;
      return true;
    }
    if (unlockBtn) unlockBtn.disabled = false;
    return false;
  };

  checkLockout();
  setInterval(checkLockout, 1000);

  const attemptLogin = async () => {
    if (checkLockout()) return;

    const emailVal = emailInput.value.trim().toLowerCase();
    const pwVal = pwInput.value;

    if (!emailVal || !pwVal) {
      if (alertBox) {
        alertBox.className = 'login-alert-box';
        alertBox.textContent = 'Please enter both your admin email and password.';
        alertBox.style.display = 'block';
      }
      return;
    }

    const storedEmail = (localStorage.getItem('havilah_auth_email') || DEFAULT_ADMIN_EMAIL).toLowerCase();
    const storedHash = localStorage.getItem('havilah_auth_pw_hash');
    const inputHash = await hashPassword(pwVal);

    if (emailVal === storedEmail && inputHash === storedHash) {
      // Successful Login
      localStorage.removeItem('havilah_failed_attempts');
      localStorage.removeItem('havilah_lockout_until');

      if (rememberCheckbox?.checked) {
        localStorage.setItem('havilah_admin_remember_token', 'true');
        localStorage.setItem('havilah_admin_token_expiry', String(Date.now() + 30 * 24 * 3600 * 1000));
      } else {
        sessionStorage.setItem('havilah_admin_authenticated', 'true');
      }

      overlay.style.transition = 'opacity 0.3s ease';
      overlay.style.opacity = '0';
      setTimeout(() => { overlay.style.display = 'none'; }, 300);
      showToast('Welcome to Havilah Admin Portal', 'success');
    } else {
      // Failed Login
      let failedAttempts = parseInt(localStorage.getItem('havilah_failed_attempts') || '0', 10) + 1;
      localStorage.setItem('havilah_failed_attempts', String(failedAttempts));

      pwInput.classList.add('shake');
      setTimeout(() => pwInput.classList.remove('shake'), 400);

      if (failedAttempts >= 5) {
        const lockoutTime = Date.now() + 5 * 60 * 1000; // 5 minute lock
        localStorage.setItem('havilah_lockout_until', String(lockoutTime));
        checkLockout();
      } else {
        const remaining = 5 - failedAttempts;
        if (alertBox) {
          alertBox.className = 'login-alert-box';
          alertBox.innerHTML = `❌ <strong>Invalid credentials.</strong><br>${remaining} attempt${remaining === 1 ? '' : 's'} remaining before 5-minute lockout.`;
          alertBox.style.display = 'block';
        }
      }
    }
  };

  unlockBtn?.addEventListener('click', attemptLogin);
  document.getElementById('admin-login-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    attemptLogin();
  });
}

function lockAdmin() {
  sessionStorage.removeItem('havilah_admin_authenticated');
  localStorage.removeItem('havilah_admin_remember_token');
  localStorage.removeItem('havilah_admin_token_expiry');
  window.location.reload();
}

function initInactivityTimer() {
  let timer;
  const resetTimer = () => {
    clearTimeout(timer);
    // Only auto-logout session storage users after 30 mins
    if (!localStorage.getItem('havilah_admin_remember_token')) {
      timer = setTimeout(() => {
        if (sessionStorage.getItem('havilah_admin_authenticated') === 'true') {
          sessionStorage.removeItem('havilah_admin_authenticated');
          alert('Session expired due to 30 minutes of inactivity. Please sign in again.');
          window.location.reload();
        }
      }, 30 * 60 * 1000);
    }
  };
  window.addEventListener('mousemove', resetTimer);
  window.addEventListener('keydown', resetTimer);
  window.addEventListener('click', resetTimer);
  resetTimer();
}

// ── TAB NAVIGATION ──
function initNavigation() {
  const navItems = document.querySelectorAll('.admin-nav-item');
  const panes = document.querySelectorAll('.admin-tab-pane');
  const topbarTitle = document.getElementById('topbar-active-title');

  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const targetTab = item.dataset.tab;
      if (!targetTab) return;

      navItems.forEach(n => n.classList.remove('active'));
      item.classList.add('active');

      panes.forEach(p => p.classList.remove('active'));
      const activePane = document.getElementById(`tab-${targetTab}`);
      if (activePane) activePane.classList.add('active');

      currentTab = targetTab;
      if (topbarTitle) topbarTitle.textContent = item.querySelector('span')?.textContent || 'Admin';

      // Load specific tab content
      refreshTabContent(targetTab);
    });
  });

  // Mobile sidebar toggle
  const sidebar = document.querySelector('.admin-sidebar');
  const toggleBtn = document.getElementById('sidebar-toggle-btn');
  toggleBtn?.addEventListener('click', () => {
    sidebar?.classList.toggle('open');
  });
}

// ── DASHBOARD CONTROLLER ──
async function initDashboard() {
  await refreshOverview();
}

async function refreshTabContent(tab) {
  switch (tab) {
    case 'overview':
      await refreshOverview();
      break;
    case 'projects':
      await loadProjectsTab();
      break;
    case 'investment':
      await loadInvestmentTab();
      break;
    case 'team':
      await loadTeamTab();
      break;
    case 'company':
      await loadCompanyTab();
      break;
    case 'inquiries':
      loadInquiriesTab();
      break;
    case 'security':
      await loadSecurityTab();
      break;
  }
}

// ── 1. OVERVIEW TAB ──
async function refreshOverview() {
  if (!window.HavilahDataStore) return;

  const [projectsData, investData, teamData, inquiries] = await Promise.all([
    window.HavilahDataStore.getCollection('projects'),
    window.HavilahDataStore.getCollection('investment'),
    window.HavilahDataStore.getCollection('team'),
    window.HavilahDataStore.getInquiries()
  ]);

  const projects = projectsData?.projects || [];
  const ongoingCount = projects.filter(p => p.status === 'ongoing').length;
  const spaces = investData?.spaces || [];
  const totalUnits = spaces.reduce((acc, s) => acc + (parseInt(s.units, 10) || 0), 0);

  const kpiProjects = document.getElementById('kpi-total-projects');
  const kpiOngoing = document.getElementById('kpi-ongoing-projects');
  const kpiUnits = document.getElementById('kpi-active-spaces');
  const kpiInquiries = document.getElementById('kpi-total-inquiries');

  if (kpiProjects) kpiProjects.textContent = projects.length;
  if (kpiOngoing) kpiOngoing.textContent = ongoingCount;
  if (kpiUnits) kpiUnits.textContent = totalUnits;
  if (kpiInquiries) kpiInquiries.textContent = inquiries.length;

  // Inquiries count badge on sidebar
  const inqBadge = document.getElementById('sidebar-inquiries-badge');
  if (inqBadge) {
    const unread = inquiries.filter(i => i.status === 'new').length;
    inqBadge.textContent = unread || inquiries.length;
    inqBadge.style.display = inquiries.length ? 'inline-block' : 'none';
  }

  // Recent Inquiries Mini Table
  const miniInq = document.getElementById('overview-recent-inquiries');
  if (miniInq) {
    if (!inquiries.length) {
      miniInq.innerHTML = `<tr><td colspan="4" style="text-align:center; color:var(--admin-text-dim); padding:2rem;">No consultation requests received yet.</td></tr>`;
    } else {
      miniInq.innerHTML = inquiries.slice(0, 5).map(inq => `
        <tr>
          <td><strong>${escapeHtml(inq.name)}</strong></td>
          <td>${escapeHtml(inq.service || inq.space_interest || 'General')}</td>
          <td><a href="tel:${escapeHtml(inq.phone)}" style="color:var(--admin-primary);">${escapeHtml(inq.phone)}</a></td>
          <td><span class="status-tag status-${inq.status === 'new' ? 'ongoing' : 'completed'}">${inq.status.toUpperCase()}</span></td>
        </tr>
      `).join('');
    }
  }
}

// ── 2. PROJECTS TAB ──
let cachedProjects = [];

async function loadProjectsTab() {
  const data = await window.HavilahDataStore.getCollection('projects');
  cachedProjects = data?.projects || [];
  renderProjectsList(cachedProjects);

  // Search input handler
  const searchInput = document.getElementById('projects-search-input');
  if (searchInput) {
    searchInput.oninput = () => {
      const q = searchInput.value.toLowerCase();
      const filtered = cachedProjects.filter(p => 
        (p.title || '').toLowerCase().includes(q) ||
        (p.location || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
      renderProjectsList(filtered);
    };
  }
}

function renderProjectsList(projects) {
  const container = document.getElementById('admin-projects-grid');
  if (!container) return;

  if (!projects.length) {
    container.innerHTML = `<div style="grid-column: 1/-1; text-align:center; padding:3rem; color:var(--admin-text-muted);">No projects found. Click "+ Add New Project" to create one.</div>`;
    return;
  }

  container.innerHTML = projects.map((proj, idx) => {
    const images = proj.images || [];
    const rawImg = images.length ? images[0] : 'assets/images/project-banner.jpeg';
    let mainImg = rawImg;
    if (!rawImg.startsWith('http') && !rawImg.startsWith('data:')) {
      if (rawImg.startsWith('/')) mainImg = '..' + rawImg;
      else mainImg = '../' + rawImg;
    }
    const statusTag = proj.status === 'completed' ? 'Completed' : 'Ongoing';
    const statusClass = proj.status === 'completed' ? 'status-completed' : 'status-ongoing';

    return `
      <div class="admin-item-card">
        <img src="${mainImg}" alt="${escapeHtml(proj.title)}" class="admin-item-img" />
        <div class="admin-item-body">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.4rem;">
            <span class="status-tag ${statusClass}">${statusTag}</span>
            <span style="font-size:0.75rem; color:var(--admin-text-dim);">${escapeHtml((proj.category || []).join(', '))}</span>
          </div>
          <h4 class="admin-item-title">${escapeHtml(proj.title)}</h4>
          <div class="admin-item-meta">📍 ${escapeHtml(proj.location || 'Nigeria')} · 📅 ${escapeHtml(proj.year || '')}</div>
          <p style="font-size:0.85rem; color:var(--admin-text-muted); line-height:1.5; margin-bottom:1rem; flex-grow:1;">
            ${escapeHtml((proj.description || '').substring(0, 100))}...
          </p>
          <div class="admin-item-actions">
            <button class="btn-admin btn-admin-outline btn-admin-sm" onclick="openProjectModal(${idx})">✏️ Edit</button>
            <button class="btn-admin btn-admin-danger btn-admin-sm" onclick="deleteProject(${idx})">🗑️ Delete</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function openProjectModal(idx = null) {
  editingProjectId = idx;
  const modal = document.getElementById('project-modal');
  const titleInput = document.getElementById('proj-form-title');
  const statusSelect = document.getElementById('proj-form-status');
  const catInput = document.getElementById('proj-form-category');
  const locInput = document.getElementById('proj-form-location');
  const yearInput = document.getElementById('proj-form-year');
  const descInput = document.getElementById('proj-form-desc');
  const imgInput = document.getElementById('proj-form-image-path');
  const modalHeading = document.getElementById('project-modal-heading');

  if (idx !== null && cachedProjects[idx]) {
    const p = cachedProjects[idx];
    if (modalHeading) modalHeading.textContent = 'Edit Project: ' + p.title;
    titleInput.value = p.title || '';
    statusSelect.value = p.status || 'completed';
    catInput.value = (p.category || []).join(', ');
    locInput.value = p.location || '';
    yearInput.value = p.year || '';
    descInput.value = p.description || '';
    imgInput.value = (p.images || []).join(', ');
  } else {
    if (modalHeading) modalHeading.textContent = 'Add New Project';
    titleInput.value = '';
    statusSelect.value = 'completed';
    catInput.value = 'Residential';
    locInput.value = 'Lagos, Nigeria';
    yearInput.value = '2026';
    descInput.value = '';
    imgInput.value = 'assets/images/project-banner.jpeg';
  }

  modal?.classList.add('active');
}

function closeProjectModal() {
  document.getElementById('project-modal')?.classList.remove('active');
}

async function saveProjectForm() {
  const title = document.getElementById('proj-form-title').value.trim();
  if (!title) {
    showToast('Project title is required', 'error');
    return;
  }

  const status = document.getElementById('proj-form-status').value;
  const category = document.getElementById('proj-form-category').value.split(',').map(s => s.trim()).filter(Boolean);
  const location = document.getElementById('proj-form-location').value.trim();
  const year = document.getElementById('proj-form-year').value.trim();
  const description = document.getElementById('proj-form-desc').value.trim();
  const images = document.getElementById('proj-form-image-path').value.split(',').map(s => s.trim()).filter(Boolean);

  const projData = {
    title,
    status,
    category,
    location,
    year,
    description,
    images: images.length ? images : ['assets/images/project-banner.jpeg']
  };

  if (editingProjectId !== null) {
    cachedProjects[editingProjectId] = projData;
  } else {
    cachedProjects.unshift(projData);
  }

  const fullData = await window.HavilahDataStore.getCollection('projects') || { projects: [] };
  fullData.projects = cachedProjects;
  window.HavilahDataStore.saveCollection('projects', fullData);

  closeProjectModal();
  renderProjectsList(cachedProjects);
  showToast('Project saved successfully!', 'success');
}

async function deleteProject(idx) {
  if (!confirm(`Are you sure you want to delete "${cachedProjects[idx]?.title}"?`)) return;

  cachedProjects.splice(idx, 1);
  const fullData = await window.HavilahDataStore.getCollection('projects') || { projects: [] };
  fullData.projects = cachedProjects;
  window.HavilahDataStore.saveCollection('projects', fullData);

  renderProjectsList(cachedProjects);
  showToast('Project deleted', 'success');
}

// ── 3. INVESTMENT TAB ──
let cachedInvestData = null;

async function loadInvestmentTab() {
  cachedInvestData = await window.HavilahDataStore.getCollection('investment') || { spaces: [], flyers: [], roi_percent: 18 };

  // Fill Global Settings
  const roiInput = document.getElementById('invest-roi-percent');
  const windowInput = document.getElementById('invest-window-months');
  const returnInput = document.getElementById('invest-total-return');

  if (roiInput) roiInput.value = cachedInvestData.roi_percent || 18;
  if (windowInput) windowInput.value = cachedInvestData.window_months || 3;
  if (returnInput) returnInput.value = cachedInvestData.total_return || 'Over 200%';

  renderInvestmentSpaces(cachedInvestData.spaces || []);
}

function renderInvestmentSpaces(spaces) {
  const container = document.getElementById('admin-spaces-list');
  if (!container) return;

  container.innerHTML = spaces.map((space, idx) => `
    <div class="stat-kpi-card" style="justify-content:space-between; align-items:flex-start; margin-bottom:1rem;">
      <div>
        <h4 style="font-size:1.15rem; color:var(--admin-text-main); margin-bottom:0.25rem;">${escapeHtml(space.name)}</h4>
        <div style="font-size:0.85rem; color:var(--admin-primary); margin-bottom:0.4rem;">
          ${space.units || 1} Units Available · Annual Rent: ${escapeHtml(space.rent || '')}
        </div>
        <div style="font-size:0.8rem; color:var(--admin-text-muted);">
          Prices: ${(space.prices || []).join(' | ')}
        </div>
      </div>
      <div style="display:flex; gap:0.5rem;">
        <button class="btn-admin btn-admin-outline btn-admin-sm" onclick="openSpaceModal(${idx})">✏️ Edit</button>
        <button class="btn-admin btn-admin-danger btn-admin-sm" onclick="deleteSpace(${idx})">🗑️</button>
      </div>
    </div>
  `).join('');
}

async function saveGlobalInvestmentSettings() {
  if (!cachedInvestData) return;
  cachedInvestData.roi_percent = parseInt(document.getElementById('invest-roi-percent').value, 10) || 18;
  cachedInvestData.window_months = parseInt(document.getElementById('invest-window-months').value, 10) || 3;
  cachedInvestData.total_return = document.getElementById('invest-total-return').value.trim() || 'Over 200%';

  window.HavilahDataStore.saveCollection('investment', cachedInvestData);
  showToast('Investment settings updated!', 'success');
}

function openSpaceModal(idx = null) {
  editingSpaceIdx = idx;
  const modal = document.getElementById('space-modal');
  const nameInp = document.getElementById('space-form-name');
  const unitsInp = document.getElementById('space-form-units');
  const rentInp = document.getElementById('space-form-rent');
  const pricesInp = document.getElementById('space-form-prices');
  const imgInp = document.getElementById('space-form-image');

  if (idx !== null && cachedInvestData.spaces[idx]) {
    const s = cachedInvestData.spaces[idx];
    nameInp.value = s.name || '';
    unitsInp.value = s.units || 1;
    rentInp.value = s.rent || '';
    pricesInp.value = (s.prices || []).join('\n');
    imgInp.value = s.image || '';
  } else {
    nameInp.value = '';
    unitsInp.value = 1;
    rentInp.value = '₦2.5m – ₦3.0m';
    pricesInp.value = '₦30m / ₦33m / ₦36m\n₦38m / ₦41m / ₦44m\n₦45m / ₦48m / ₦51m';
    imgInp.value = 'assets/images/miniflat.jpeg';
  }

  modal?.classList.add('active');
}

function closeSpaceModal() {
  document.getElementById('space-modal')?.classList.remove('active');
}

function saveSpaceForm() {
  const name = document.getElementById('space-form-name').value.trim();
  if (!name) {
    showToast('Space name is required', 'error');
    return;
  }

  const spaceObj = {
    name,
    units: parseInt(document.getElementById('space-form-units').value, 10) || 1,
    rent: document.getElementById('space-form-rent').value.trim(),
    prices: document.getElementById('space-form-prices').value.split('\n').map(s => s.trim()).filter(Boolean),
    image: document.getElementById('space-form-image').value.trim() || 'assets/images/miniflat.jpeg',
    years: '16 – 20 Years'
  };

  if (!cachedInvestData.spaces) cachedInvestData.spaces = [];

  if (editingSpaceIdx !== null) {
    cachedInvestData.spaces[editingSpaceIdx] = spaceObj;
  } else {
    cachedInvestData.spaces.push(spaceObj);
  }

  window.HavilahDataStore.saveCollection('investment', cachedInvestData);
  closeSpaceModal();
  renderInvestmentSpaces(cachedInvestData.spaces);
  showToast('Space unit saved successfully!', 'success');
}

function deleteSpace(idx) {
  if (!confirm(`Delete space "${cachedInvestData.spaces[idx]?.name}"?`)) return;
  cachedInvestData.spaces.splice(idx, 1);
  window.HavilahDataStore.saveCollection('investment', cachedInvestData);
  renderInvestmentSpaces(cachedInvestData.spaces);
  showToast('Space deleted', 'success');
}

// ── 4. TEAM TAB ──
let cachedTeamData = null;

async function loadTeamTab() {
  cachedTeamData = await window.HavilahDataStore.getCollection('team') || { members: [] };
  renderTeamList(cachedTeamData.members || []);
}

function renderTeamList(members) {
  const container = document.getElementById('admin-team-list');
  if (!container) return;

  container.innerHTML = members.map((m, idx) => `
    <div class="stat-kpi-card" style="justify-content:space-between; margin-bottom:1rem;">
      <div style="display:flex; gap:1rem; align-items:center;">
        <div style="width:48px; height:48px; border-radius:50%; background:var(--admin-emerald); color:white; display:flex; align-items:center; justify-content:center; font-weight:700;">
          ${m.initials || m.name[0]}
        </div>
        <div>
          <h4 style="font-size:1.05rem; color:var(--admin-text-main); margin-bottom:0.2rem;">${escapeHtml(m.name)}</h4>
          <span style="font-size:0.8rem; color:var(--admin-primary);">${escapeHtml(m.role)} (${m.department === 'board' ? 'Board' : 'Operations'})</span>
        </div>
      </div>
      <div style="display:flex; gap:0.5rem;">
        <button class="btn-admin btn-admin-outline btn-admin-sm" onclick="openTeamModal(${idx})">✏️ Edit</button>
        <button class="btn-admin btn-admin-danger btn-admin-sm" onclick="deleteTeamMember(${idx})">🗑️</button>
      </div>
    </div>
  `).join('');
}

function openTeamModal(idx = null) {
  editingMemberIdx = idx;
  const modal = document.getElementById('team-modal');
  const nameInp = document.getElementById('team-form-name');
  const roleInp = document.getElementById('team-form-role');
  const deptInp = document.getElementById('team-form-dept');
  const qualInp = document.getElementById('team-form-qual');
  const bioInp = document.getElementById('team-form-bio');

  if (idx !== null && cachedTeamData.members[idx]) {
    const m = cachedTeamData.members[idx];
    nameInp.value = m.name || '';
    roleInp.value = m.role || '';
    deptInp.value = m.department || 'board';
    qualInp.value = m.qualifications || '';
    bioInp.value = m.bio || '';
  } else {
    nameInp.value = '';
    roleInp.value = 'Director';
    deptInp.value = 'board';
    qualInp.value = '';
    bioInp.value = '';
  }

  modal?.classList.add('active');
}

function closeTeamModal() {
  document.getElementById('team-modal')?.classList.remove('active');
}

function saveTeamMemberForm() {
  const name = document.getElementById('team-form-name').value.trim();
  if (!name) {
    showToast('Name is required', 'error');
    return;
  }

  const member = {
    name,
    role: document.getElementById('team-form-role').value.trim(),
    department: document.getElementById('team-form-dept').value,
    qualifications: document.getElementById('team-form-qual').value.trim(),
    bio: document.getElementById('team-form-bio').value.trim(),
    initials: name.split(' ').map(n => n[0]).slice(0, 2).join('')
  };

  if (!cachedTeamData.members) cachedTeamData.members = [];

  if (editingMemberIdx !== null) {
    cachedTeamData.members[editingMemberIdx] = member;
  } else {
    cachedTeamData.members.push(member);
  }

  window.HavilahDataStore.saveCollection('team', cachedTeamData);
  closeTeamModal();
  renderTeamList(cachedTeamData.members);
  showToast('Team member saved!', 'success');
}

function deleteTeamMember(idx) {
  if (!confirm(`Remove ${cachedTeamData.members[idx]?.name}?`)) return;
  cachedTeamData.members.splice(idx, 1);
  window.HavilahDataStore.saveCollection('team', cachedTeamData);
  renderTeamList(cachedTeamData.members);
  showToast('Team member removed', 'success');
}

// ── 5. COMPANY INFO & BANKING TAB ──
async function loadCompanyTab() {
  const comp = await window.HavilahDataStore.getCollection('company') || {};

  document.getElementById('comp-name').value = comp.name || '';
  document.getElementById('comp-tagline').value = comp.tagline || '';
  document.getElementById('comp-phone').value = comp.phone || '';
  document.getElementById('comp-email').value = comp.email || '';
  document.getElementById('comp-rc').value = comp.rc || 'RC 1492175';
  document.getElementById('comp-address').value = comp.address || '';
  document.getElementById('comp-fcmb').value = comp.fcmb || '';
  document.getElementById('comp-gtb').value = comp.gtb || '';
}

function saveCompanySettings() {
  const data = {
    name: document.getElementById('comp-name').value.trim(),
    tagline: document.getElementById('comp-tagline').value.trim(),
    phone: document.getElementById('comp-phone').value.trim(),
    email: document.getElementById('comp-email').value.trim(),
    rc: document.getElementById('comp-rc').value.trim(),
    address: document.getElementById('comp-address').value.trim(),
    fcmb: document.getElementById('comp-fcmb').value.trim(),
    gtb: document.getElementById('comp-gtb').value.trim()
  };

  window.HavilahDataStore.saveCollection('company', data);
  showToast('Company & Banking info saved!', 'success');
}

// ── 6. INQUIRIES & LEADS TAB ──
function loadInquiriesTab() {
  const inquiries = window.HavilahDataStore.getInquiries();
  const container = document.getElementById('admin-inquiries-table-body');
  if (!container) return;

  if (!inquiries.length) {
    container.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:3rem; color:var(--admin-text-muted);">No inquiries logged yet. Test by submitting a form on the contact page.</td></tr>`;
    return;
  }

  container.innerHTML = inquiries.map(inq => `
    <tr>
      <td><strong>${escapeHtml(inq.name)}</strong></td>
      <td>
        <div><a href="tel:${escapeHtml(inq.phone)}" style="color:var(--admin-primary);">${escapeHtml(inq.phone)}</a></div>
        <div style="font-size:0.8rem; color:var(--admin-text-dim);">${escapeHtml(inq.email || '')}</div>
      </td>
      <td>${escapeHtml(inq.service || inq.space_interest || 'General')}</td>
      <td>${escapeHtml((inq.message || '').substring(0, 80))}</td>
      <td>
        <select class="admin-select" style="padding:0.3rem 0.5rem; font-size:0.8rem;" onchange="changeLeadStatus('${inq.id}', this.value)">
          <option value="new" ${inq.status === 'new' ? 'selected' : ''}>NEW</option>
          <option value="contacted" ${inq.status === 'contacted' ? 'selected' : ''}>CONTACTED</option>
          <option value="closed" ${inq.status === 'closed' ? 'selected' : ''}>CLOSED</option>
        </select>
      </td>
      <td>
        <div style="display:flex; gap:0.4rem;">
          <a href="https://wa.me/${inq.phone ? inq.phone.replace(/[^0-9]/g, '') : ''}" target="_blank" class="btn-admin btn-admin-emerald btn-admin-sm" title="WhatsApp">💬</a>
          <button class="btn-admin btn-admin-danger btn-admin-sm" onclick="removeInquiry('${inq.id}')">🗑️</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function changeLeadStatus(id, status) {
  window.HavilahDataStore.updateInquiryStatus(id, status);
  showToast(`Lead status updated to ${status}`, 'success');
}

function removeInquiry(id) {
  if (!confirm('Delete this inquiry record?')) return;
  window.HavilahDataStore.deleteInquiry(id);
  loadInquiriesTab();
  showToast('Inquiry deleted', 'success');
}

// ── 7. ADMIN SECURITY & CREDENTIALS TAB ──
async function loadSecurityTab() {
  const emailDisplay = document.getElementById('sec-current-email-display');
  const activeEmail = localStorage.getItem('havilah_auth_email') || DEFAULT_ADMIN_EMAIL;
  if (emailDisplay) emailDisplay.textContent = activeEmail;
}

async function handlePasswordChange() {
  const currentPw = document.getElementById('sec-current-pw').value;
  const newPw = document.getElementById('sec-new-pw').value;
  const confirmPw = document.getElementById('sec-confirm-pw').value;

  if (!currentPw || !newPw || !confirmPw) {
    showToast('Please fill in all password fields', 'error');
    return;
  }

  const storedHash = localStorage.getItem('havilah_auth_pw_hash');
  const currentHash = await hashPassword(currentPw);

  if (currentHash !== storedHash) {
    showToast('Current password does not match!', 'error');
    document.getElementById('sec-current-pw').classList.add('shake');
    setTimeout(() => document.getElementById('sec-current-pw').classList.remove('shake'), 400);
    return;
  }

  if (newPw.length < 6) {
    showToast('New password must be at least 6 characters long', 'error');
    return;
  }

  if (newPw !== confirmPw) {
    showToast('New password and confirmation do not match!', 'error');
    return;
  }

  const newHash = await hashPassword(newPw);
  localStorage.setItem('havilah_auth_pw_hash', newHash);

  document.getElementById('sec-current-pw').value = '';
  document.getElementById('sec-new-pw').value = '';
  document.getElementById('sec-confirm-pw').value = '';

  showToast('Password changed successfully!', 'success');
}

// ── UTILITIES ──
const escapeHtml = (str) => String(str || '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

function showToast(message, type = 'info') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast-msg ${type}`;
  toast.innerHTML = `
    <span>${type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ'}</span>
    <span>${escapeHtml(message)}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}
