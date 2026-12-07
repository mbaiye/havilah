// Usage: node scripts/hash-password.mjs
// Prompts for the admin password and prints the value for ADMIN_PASSWORD_HASH,
// plus a fresh ADMIN_SESSION_SECRET. Nothing is written to disk.
import { scryptSync, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';

const rl = createInterface({ input: process.stdin, output: process.stdout });
rl._writeToOutput = (s) => { if (!rl.muted) process.stdout.write(s); };
process.stdout.write('New admin password (12+ characters): ');
rl.muted = true;
rl.question('', (pw) => {
  rl.close();
  process.stdout.write('\n');
  if (pw.length < 12) { console.error('Use at least 12 characters.'); process.exit(1); }
  const N = 16384, r = 8, p = 1, salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 32, { N, r, p });
  console.log(`\nADMIN_PASSWORD_HASH=scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${hash.toString('base64')}`);
  console.log(`ADMIN_SESSION_SECRET=${randomBytes(32).toString('base64url')}`);
});
