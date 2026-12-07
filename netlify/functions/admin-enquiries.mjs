// Reads (and deletes spam from) Netlify Forms submissions. Enquiries never go into the git repo.
import { json, guard } from '../lib/admin.mjs';

const api = (path, init = {}) => fetch(`https://api.netlify.com/api/v1${path}`, {
  ...init, headers: { authorization: `Bearer ${process.env.NETLIFY_API_TOKEN}`, 'user-agent': 'havilah-admin' }
});

export default async (req) => {
  const blocked = guard(req);
  if (blocked) return blocked;
  const site = process.env.NETLIFY_SITE_ID || process.env.SITE_ID;
  if (!process.env.NETLIFY_API_TOKEN || !site) return json(503, { error: 'Enquiries are not connected yet: add NETLIFY_API_TOKEN in Netlify.' });

  if (req.method === 'DELETE') {
    const id = new URL(req.url).searchParams.get('id') || '';
    if (!/^[0-9a-f]{24}$/.test(id)) return json(400, { error: 'Unexpected id.' });
    const res = await api(`/submissions/${id}`, { method: 'DELETE' });
    return res.ok ? json(200, { ok: true }) : json(502, { error: `Netlify ${res.status}` });
  }
  if (req.method !== 'GET') return json(405, { error: 'Method not allowed' });

  const res = await api(`/sites/${site}/submissions?per_page=100`);
  if (!res.ok) return json(502, { error: `Netlify ${res.status}` });
  const list = await res.json();
  return json(200, {
    enquiries: list.map(s => ({
      id: s.id,
      date: s.created_at,
      form: s.form_name,
      data: Object.fromEntries(Object.entries(s.data || {}).filter(([k]) => !['ip', 'user_agent', 'referrer', 'bot-field', 'form-name'].includes(k)))
    }))
  });
};

export const config = { path: '/api/admin/enquiries' };
