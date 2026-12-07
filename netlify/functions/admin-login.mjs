import { json, guard, checkPassword, sessionCookie, readJson } from '../lib/admin.mjs';

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const blocked = guard(req, { needAuth: false });
  if (blocked) return blocked;
  const body = await readJson(req);
  if (!checkPassword(body?.password)) {
    await new Promise(r => setTimeout(r, 800)); // slow down guessing
    return json(401, { error: 'That password is not right.' });
  }
  return json(200, { ok: true }, { 'set-cookie': sessionCookie() });
};

export const config = {
  path: '/api/admin/login',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
