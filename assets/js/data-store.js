/**
 * Havilah Image Developments Ltd — site content loader.
 * Reads the published _data/*.json files. The admin edits those files through
 * Netlify Functions and Git, so every visitor sees the same published content.
 */
const HavilahDataStore = (() => {
  const files = ['company', 'projects', 'investment', 'team', 'services', 'home', 'about'];
  const cache = {};
  const base = location.pathname.includes('/admin') ? '../' : '';

  function getCollection(name) {
    if (!files.includes(name)) return Promise.resolve(null);
    if (!cache[name]) {
      cache[name] = fetch(`${base}_data/${name}.json`, { cache: 'no-cache' })
        .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .catch(err => { console.warn(`Could not load ${name}:`, err); delete cache[name]; return null; });
    }
    return cache[name];
  }

  // Clear drafts left by the old browser-only admin so they can never mask published content.
  try { Object.keys(localStorage).filter(k => k.startsWith('havilah_cms_data_')).forEach(k => localStorage.removeItem(k)); } catch (e) {}

  return { getCollection, files };
})();

window.HavilahDataStore = HavilahDataStore;
