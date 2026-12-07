// Commits changed _data/*.json files (and photos uploaded earlier) to GitHub in one commit.
// Netlify redeploys the site from that commit.
import { json, guard, readJson, createBlob, commitFiles, DATA_FILES, UPLOAD_RE } from '../lib/admin.mjs';

const LABELS = { company: 'company details', projects: 'projects', investment: 'investment', team: 'team', services: 'services', home: 'home page', about: 'about page' };

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const blocked = guard(req);
  if (blocked) return blocked;
  const body = await readJson(req);
  const data = body?.data && typeof body.data === 'object' ? body.data : {};
  const names = Object.keys(data).filter(k => DATA_FILES.includes(k));
  const blobs = Array.isArray(body?.blobs) ? body.blobs : [];
  if (!names.length && !blobs.length) return json(400, { error: 'Nothing to publish.' });
  if (blobs.some(b => !UPLOAD_RE.test(String(b?.path)) || !/^[0-9a-f]{40}$/.test(String(b?.sha)))) return json(400, { error: 'Unexpected photo reference.' });
  for (const n of names) {
    if (!data[n] || typeof data[n] !== 'object' || Array.isArray(data[n])) return json(400, { error: `The ${LABELS[n]} data is not valid.` });
  }
  try {
    const entries = [];
    for (const n of names) {
      const blob = await createBlob(JSON.stringify(data[n], null, 2) + '\n', 'utf-8');
      entries.push({ path: `_data/${n}.json`, sha: blob.sha });
    }
    blobs.forEach(b => entries.push({ path: b.path, sha: b.sha }));
    const what = names.map(n => LABELS[n]).join(', ') || 'photos';
    const sha = await commitFiles(entries, `Update ${what} from the website admin`);
    return json(200, { ok: true, commit: sha });
  } catch (e) {
    return json(e.status || 500, { error: e.message });
  }
};

export const config = { path: '/api/admin/publish' };
