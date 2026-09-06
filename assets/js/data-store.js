/**
 * Havilah Image Developments Ltd - Unified Data Store
 * Provides seamless client-side data management, caching in localStorage
 * with fallback to static _data/*.json files.
 */

const HavilahDataStore = (() => {
  const STORAGE_KEY_PREFIX = 'havilah_cms_data_';
  const INQUIRIES_KEY = 'havilah_cms_inquiries';

  const defaultFiles = {
    company: '_data/company.json',
    projects: '_data/projects.json',
    investment: '_data/investment.json',
    team: '_data/team.json',
    services: '_data/services.json',
    home: '_data/home.json',
    about: '_data/about.json'
  };

  // Cache in memory during session
  const memoryCache = {};

  // Fetch or load from localStorage
  async function getCollection(name) {
    // Check localStorage first
    const stored = localStorage.getItem(STORAGE_KEY_PREFIX + name);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        memoryCache[name] = parsed;
        return parsed;
      } catch (e) {
        console.warn('Failed to parse localStorage data for', name, e);
      }
    }

    // If already in memory cache
    if (memoryCache[name]) {
      return memoryCache[name];
    }

    // Otherwise fetch from JSON file
    const path = defaultFiles[name];
    if (!path) return null;

    try {
      // Fix relative path if inside /admin or subfolder
      const rootPath = window.location.pathname.includes('/admin') ? '../' + path : path;
      const response = await fetch(rootPath);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      memoryCache[name] = data;
      return data;
    } catch (err) {
      console.warn(`Could not fetch data for ${name} from ${path}:`, err);
      return null;
    }
  }

  // Save collection to localStorage (for instant live preview across site)
  function saveCollection(name, data) {
    memoryCache[name] = data;
    try {
      localStorage.setItem(STORAGE_KEY_PREFIX + name, JSON.stringify(data));
      // Dispatch custom event for real-time live page updates if open
      window.dispatchEvent(new CustomEvent('havilah:datachange', { detail: { collection: name, data } }));
      return true;
    } catch (e) {
      console.error('Error saving to localStorage:', e);
      return false;
    }
  }

  // Reset a collection back to default JSON file
  async function resetCollection(name) {
    localStorage.removeItem(STORAGE_KEY_PREFIX + name);
    delete memoryCache[name];
    return await getCollection(name);
  }

  // Reset all collections
  function resetAll() {
    Object.keys(defaultFiles).forEach(name => {
      localStorage.removeItem(STORAGE_KEY_PREFIX + name);
      delete memoryCache[name];
    });
  }

  // Check if collection has modified draft in localStorage
  function isModified(name) {
    return !!localStorage.getItem(STORAGE_KEY_PREFIX + name);
  }

  // Inquiries / Leads management
  function getInquiries() {
    try {
      const list = localStorage.getItem(INQUIRIES_KEY);
      return list ? JSON.parse(list) : [];
    } catch (e) {
      return [];
    }
  }

  function saveInquiry(inquiry) {
    const list = getInquiries();
    const newInquiry = {
      id: 'inq_' + Date.now(),
      date: new Date().toISOString(),
      status: 'new', // new, contacted, closed
      ...inquiry
    };
    list.unshift(newInquiry);
    localStorage.setItem(INQUIRIES_KEY, JSON.stringify(list));
    return newInquiry;
  }

  function updateInquiryStatus(id, status) {
    const list = getInquiries();
    const item = list.find(i => i.id === id);
    if (item) {
      item.status = status;
      localStorage.setItem(INQUIRIES_KEY, JSON.stringify(list));
      return true;
    }
    return false;
  }

  function deleteInquiry(id) {
    let list = getInquiries();
    list = list.filter(i => i.id !== id);
    localStorage.setItem(INQUIRIES_KEY, JSON.stringify(list));
  }

  return {
    getCollection,
    saveCollection,
    resetCollection,
    resetAll,
    isModified,
    getInquiries,
    saveInquiry,
    updateInquiryStatus,
    deleteInquiry
  };
})();

// Export to window
if (typeof window !== 'undefined') {
  window.HavilahDataStore = HavilahDataStore;
}
