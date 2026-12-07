# Website admin setup

The admin at `/admin` edits the `_data/*.json` files and uploads photos to
`assets/images/uploads/`. Publishing commits those files to this repository through
Netlify Functions (`netlify/functions/admin-*.mjs`). Netlify then redeploys the site.
Enquiries are read from Netlify Forms and are never stored in git.

Nothing secret is in the browser or the repo. Set these in
**Netlify → Site configuration → Environment variables** (scope: Functions):

| Variable | Required | What it is |
|---|---|---|
| `ADMIN_PASSWORD_HASH` | yes | scrypt hash of the admin password |
| `ADMIN_SESSION_SECRET` | yes | 32+ random bytes, signs the session cookie |
| `GITHUB_TOKEN` | yes, to publish | fine-grained token for this repo only |
| `GITHUB_REPO` | no | defaults to `mbaiye/havilah` |
| `GITHUB_BRANCH` | no | defaults to `main` |
| `NETLIFY_API_TOKEN` | no, for the Enquiries inbox | Netlify personal access token |
| `NETLIFY_SITE_ID` | no | falls back to Netlify's built-in `SITE_ID` |

## 1. Password and session secret

```bash
node scripts/hash-password.mjs
```

It asks for the password (12+ characters, input hidden) and prints both
`ADMIN_PASSWORD_HASH` and `ADMIN_SESSION_SECRET`. Paste both into Netlify.
To change the password later, run it again and replace `ADMIN_PASSWORD_HASH`.
Replacing `ADMIN_SESSION_SECRET` signs everyone out.

## 2. GitHub token

GitHub → Settings → Developer settings → Fine-grained tokens → Generate:

- Repository access: **Only select repositories** → `mbaiye/havilah`
- Permissions: **Contents: Read and write** (nothing else)
- Expiry: set one and put a reminder in the calendar; publishing stops when it expires

## 3. Enquiries (optional)

Netlify → User settings → Applications → Personal access tokens → New token.
Add it as `NETLIFY_API_TOKEN`. Make sure **Forms → Form detection** is enabled for the site.
Note: a Netlify personal token can act on every site in that account, so keep it only in
the Functions-scoped environment variable.

## 4. Deploy and check

Redeploy (environment variables apply on the next deploy), then open `/admin`, sign in,
change something small, publish, and confirm a commit titled
"Update … from the website admin" appears on `main`.

## Security notes

- Session: HttpOnly, Secure, SameSite=Strict cookie, 8 hours, HMAC-signed.
- Every write needs the session cookie and the `x-havilah-admin` header (blocks cross-site posts).
- Login: constant-time compare, 0.8 s delay on failure, and Netlify function rate limiting
  (10 tries a minute per IP) where your plan supports it.
- Publish can only write the seven `_data/*.json` files and JPEG/PNG/WebP files under
  `assets/images/uploads/` (3 MB each, checked by file signature).
- `/admin/*` is served with a strict Content-Security-Policy, `noindex` and `no-store`.
- `netlify/`, `scripts/` and this file return 404 on the live site.
