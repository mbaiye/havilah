import { json, configured, isAuthed } from '../lib/admin.mjs';

export default async (req) => {
  if (!configured()) return json(503, { authed: false, error: 'The admin is not set up yet. Add ADMIN_PASSWORD_HASH and ADMIN_SESSION_SECRET in Netlify.' });
  if (!isAuthed(req)) return json(401, { authed: false });
  return json(200, {
    authed: true,
    publishing: Boolean(process.env.GITHUB_TOKEN),
    enquiries: Boolean(process.env.NETLIFY_API_TOKEN)
  });
};

export const config = { path: '/api/admin/session' };
