import { json, clearCookie } from '../lib/admin.mjs';

export default async (req) => {
  if (req.method !== 'POST' || req.headers.get('x-havilah-admin') !== '1') return json(403, { error: 'Forbidden' });
  return json(200, { ok: true }, { 'set-cookie': clearCookie() });
};

export const config = { path: '/api/admin/logout' };
