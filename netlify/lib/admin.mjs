// Shared helpers for the Havilah admin functions.
// Secrets live only in Netlify environment variables, never in the browser:
//   ADMIN_PASSWORD_HASH   scrypt hash from scripts/hash-password.mjs
//   ADMIN_SESSION_SECRET  long random string used to sign the session cookie
//   GITHUB_TOKEN          fine-grained token: Contents read/write on the site repo only
//   GITHUB_REPO           optional, default "mbaiye/havilah"
//   GITHUB_BRANCH         optional, default "main"
//   NETLIFY_API_TOKEN     optional, lets the admin read form enquiries
//   NETLIFY_SITE_ID       optional, falls back to Netlify's SITE_ID
import { createHmac, scryptSync, timingSafeEqual, randomBytes } from 'node:crypto';

const COOKIE = 'hv_admin';
const SESSION_HOURS = 8;
const env = (k, d = '') => process.env[k] || d;

export const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
  });

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const sign = (payload) => createHmac('sha256', env('ADMIN_SESSION_SECRET')).update(payload).digest('base64url');

export function configured() {
  return Boolean(env('ADMIN_PASSWORD_HASH') && env('ADMIN_SESSION_SECRET').length >= 32);
}

// Format: scrypt$N$r$p$salt(base64)$hash(base64)
export function checkPassword(password) {
  const parts = env('ADMIN_PASSWORD_HASH').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt' || typeof password !== 'string' || !password) return false;
  const [, N, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, 'base64');
  const got = scryptSync(password, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p, maxmem: 256 * 1024 * 1024 });
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export function sessionCookie() {
  const payload = b64u(JSON.stringify({ exp: Date.now() + SESSION_HOURS * 3600e3, n: b64u(randomBytes(9)) }));
  const value = `${payload}.${sign(payload)}`;
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`;
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export function isAuthed(req) {
  if (!configured()) return false;
  const raw = (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return false;
  const [payload, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!payload || !sig) return false;
  const good = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (good.length !== given.length || !timingSafeEqual(good, given)) return false;
  try { return JSON.parse(Buffer.from(payload, 'base64url').toString()).exp > Date.now(); } catch { return false; }
}

// Blocks cross-site form posts: the admin page always sends this header, browsers won't add it cross-origin without CORS.
export function guard(req, { needAuth = true } = {}) {
  if (req.method !== 'GET' && req.headers.get('x-havilah-admin') !== '1') return json(403, { error: 'Forbidden' });
  if (!configured()) return json(503, { error: 'The admin is not set up yet. Add ADMIN_PASSWORD_HASH and ADMIN_SESSION_SECRET in Netlify.' });
  if (needAuth && !isAuthed(req)) return json(401, { error: 'Please sign in again.' });
  return null;
}

// ── GitHub ──
const repo = () => env('GITHUB_REPO', 'mbaiye/havilah');
const branch = () => env('GITHUB_BRANCH', 'main');

export async function gh(path, init = {}) {
  if (!env('GITHUB_TOKEN')) throw Object.assign(new Error('Publishing is not set up: GITHUB_TOKEN is missing in Netlify.'), { status: 503 });
  const res = await fetch(`https://api.github.com/repos/${repo()}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env('GITHUB_TOKEN')}`,
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': 'havilah-admin',
      ...(init.body ? { 'content-type': 'application/json' } : {})
    }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(`GitHub ${res.status}: ${body.message || 'request failed'}`), { status: 502 });
  return body;
}

export const createBlob = (content, encoding) =>
  gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content, encoding }) });

export async function commitFiles(entries, message) {
  const ref = await gh(`/git/ref/heads/${branch()}`);
  const head = ref.object.sha;
  const parent = await gh(`/git/commits/${head}`);
  const tree = await gh('/git/trees', {
    method: 'POST',
    body: JSON.stringify({ base_tree: parent.tree.sha, tree: entries.map(e => ({ path: e.path, mode: '100644', type: 'blob', sha: e.sha })) })
  });
  const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message, tree: tree.sha, parents: [head] }) });
  await gh(`/git/refs/heads/${branch()}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  return commit.sha;
}

// ── What the admin may write ──
export const DATA_FILES = ['company', 'projects', 'investment', 'team', 'services', 'home', 'about'];
export const UPLOAD_RE = /^assets\/images\/uploads\/[a-z0-9][a-z0-9-]{0,80}\.(jpg|jpeg|png|webp)$/;
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

export async function readJson(req) {
  try { return await req.json(); } catch { return null; }
}
