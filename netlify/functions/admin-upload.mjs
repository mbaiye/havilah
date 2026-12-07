// Stores one photo in GitHub as a blob. It becomes part of the site only when "Publish" commits it.
import { json, guard, readJson, createBlob, UPLOAD_RE, MAX_UPLOAD_BYTES } from '../lib/admin.mjs';

const MAGIC = { jpg: [0xff, 0xd8, 0xff], jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47], webp: [0x52, 0x49, 0x46, 0x46] };

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const blocked = guard(req);
  if (blocked) return blocked;
  const body = await readJson(req);
  const path = String(body?.path || '');
  if (!UPLOAD_RE.test(path)) return json(400, { error: 'Unexpected file name.' });
  const bytes = Buffer.from(String(body?.base64 || ''), 'base64');
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) return json(413, { error: 'Photo is too large (3 MB limit).' });
  const ext = path.split('.').pop();
  if (!MAGIC[ext].every((b, i) => bytes[i] === b)) return json(400, { error: 'That file is not a JPEG, PNG or WebP image.' });
  try {
    const blob = await createBlob(bytes.toString('base64'), 'base64');
    return json(200, { path, sha: blob.sha });
  } catch (e) {
    return json(e.status || 500, { error: e.message });
  }
};

export const config = { path: '/api/admin/upload' };
