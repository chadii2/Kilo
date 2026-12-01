'use strict';
/*
 * Create an account (or reset a password) from the command line.
 *
 *   npm run add-user -- you@example.com "Your Name"
 *   npm run add-user -- you@example.com "Your Name" "a-password-you-choose"
 *   npm run reset-password -- you@example.com
 *
 * A strong password is generated when you do not give one. It is printed once: save it.
 * With DATABASE_URL set, this talks to that Postgres database (for a hosted database
 * reached from your own machine, use its external URL and DATABASE_SSL=true).
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../server/db');

function generatePassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (const b of crypto.randomBytes(16)) out += alphabet[b % alphabet.length];
  return out.replace(/(.{4})(?=.)/g, '$1-');
}

(async () => {
  const args = process.argv.slice(2);
  const reset = args.includes('--reset');
  const [emailArg, nameArg, passwordArg] = args.filter((a) => a !== '--reset');
  const email = String(emailArg || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    console.error('Usage: npm run add-user -- you@example.com "Your Name" [password]');
    process.exit(1);
  }
  const password = (reset ? nameArg : passwordArg) || generatePassword();
  if (password.length < 8) { console.error('Use a password with at least 8 characters.'); process.exit(1); }
  await db.init();
  const hash = await bcrypt.hash(password, 11);
  const existing = await db.getUserByEmail(email);
  if (reset) {
    if (!existing) { console.error('No account with that email.'); process.exit(1); }
    await db.setPassword(existing.id, hash);
    console.log('\nPassword reset. Every device is signed out.');
  } else {
    if (existing) { console.error('An account with that email already exists. Use: npm run reset-password -- ' + email); process.exit(1); }
    await db.createUser({ id: crypto.randomBytes(12).toString('hex'), email, name: nameArg || email.split('@')[0], passwordHash: hash });
    console.log('\nAccount created.');
  }
  console.log('  Email:    ' + email);
  console.log('  Password: ' + password + '\n');
  await db.close();
})().catch((err) => { console.error(err); process.exit(1); });
