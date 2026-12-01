'use strict';
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const db = require('./db');

const COOKIE = 'kilo_session';
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000; // 60 days
const PROD = process.env.NODE_ENV === 'production';

let secret = process.env.SESSION_SECRET;
if (!secret) {
  if (PROD) throw new Error('SESSION_SECRET is required in production. Set it to a long random string.');
  secret = crypto.randomBytes(32).toString('hex');
  console.warn('[auth] SESSION_SECRET not set: using a temporary one, sign-ins reset when the server restarts.');
}

const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 11);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const cleanEmail = (v) => String(v || '').trim().toLowerCase().slice(0, 200);
const newId = () => crypto.randomBytes(12).toString('hex');
const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name });

function signupMode() {
  if (String(process.env.ALLOW_SIGNUP || 'true').toLowerCase() === 'false') return 'closed';
  return process.env.SIGNUP_CODE ? 'code' : 'open';
}

function setSession(res, user) {
  const token = jwt.sign({ sub: user.id, v: user.tokenVersion }, secret, { expiresIn: Math.floor(MAX_AGE_MS / 1000) });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: PROD, maxAge: MAX_AGE_MS, path: '/' });
}
function clearSession(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'lax', secure: PROD, path: '/' });
}

// Loads the signed-in user or answers 401.
async function requireUser(req, res, next) {
  try {
    const token = req.cookies && req.cookies[COOKIE];
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
    let payload;
    try { payload = jwt.verify(token, secret); } catch (e) { clearSession(res); return res.status(401).json({ error: 'Your session ended. Sign in again.' }); }
    const user = await db.getUserById(payload.sub);
    if (!user || user.tokenVersion !== payload.v) { clearSession(res); return res.status(401).json({ error: 'Your session ended. Sign in again.' }); }
    req.user = user;
    next();
  } catch (err) { next(err); }
}

async function createAccount({ email, name, password }) {
  const passwordHash = await bcrypt.hash(password, 11);
  return db.createUser({ id: newId(), email, name: String(name || '').trim().slice(0, 80), passwordHash });
}

// Accounts listed in SEED_USERS ("email:password,email2:password2") are created at start-up if missing.
async function seedUsers() {
  const raw = process.env.SEED_USERS;
  if (!raw) return;
  for (const pair of raw.split(',')) {
    const i = pair.indexOf(':');
    if (i < 1) continue;
    const email = cleanEmail(pair.slice(0, i));
    const password = pair.slice(i + 1).trim();
    if (!EMAIL_RE.test(email) || password.length < 8) { console.warn('[auth] SEED_USERS entry skipped (needs email:password, 8+ characters):', email); continue; }
    if (await db.getUserByEmail(email)) continue;
    await createAccount({ email, name: email.split('@')[0], password });
    console.log('[auth] created seeded account for', email);
  }
}

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many attempts. Wait a few minutes and try again.' }
});

const router = express.Router();

router.get('/config', (req, res) => res.json({ signup: signupMode() }));

router.post('/register', limiter, async (req, res, next) => {
  try {
    const mode = signupMode();
    if (mode === 'closed') return res.status(403).json({ error: 'New accounts are switched off. Ask the owner for an account.' });
    const b = req.body || {};
    if (mode === 'code') {
      const given = Buffer.from(String(b.code || ''));
      const want = Buffer.from(String(process.env.SIGNUP_CODE));
      if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return res.status(403).json({ error: 'That invite code is not right.' });
    }
    const email = cleanEmail(b.email);
    const password = String(b.password || '');
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (password.length < 8) return res.status(400).json({ error: 'Use a password with at least 8 characters.' });
    if (password.length > 200) return res.status(400).json({ error: 'That password is too long.' });
    if (await db.getUserByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists. Sign in instead.' });
    let user;
    try { user = await createAccount({ email, name: b.name, password }); } catch (err) {
      // Two sign-ups for the same email at once: the database's unique rule catches the second.
      if (err && (err.code === '23505' || /UNIQUE constraint/i.test(String(err.message)))) return res.status(409).json({ error: 'An account with that email already exists. Sign in instead.' });
      throw err;
    }
    setSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  } catch (err) { next(err); }
});

router.post('/login', limiter, async (req, res, next) => {
  try {
    const b = req.body || {};
    const email = cleanEmail(b.email);
    const password = String(b.password || '');
    const user = email ? await db.getUserByEmail(email) : null;
    // Compare against a dummy hash when the email is unknown so both cases take the same time.
    const hash = user ? user.passwordHash : DUMMY_HASH;
    const ok = await bcrypt.compare(password, hash);
    if (!user || !ok) return res.status(401).json({ error: 'Email or password is not right.' });
    setSession(res, user);
    res.json({ user: publicUser(user) });
  } catch (err) { next(err); }
});

router.post('/logout', (req, res) => { clearSession(res); res.json({ ok: true }); });

router.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

router.post('/password', limiter, requireUser, async (req, res, next) => {
  try {
    const b = req.body || {};
    const next_ = String(b.next || '');
    if (!(await bcrypt.compare(String(b.current || ''), req.user.passwordHash))) return res.status(400).json({ error: 'Your current password is not right.' });
    if (next_.length < 8) return res.status(400).json({ error: 'Use a new password with at least 8 characters.' });
    if (next_.length > 200) return res.status(400).json({ error: 'That password is too long.' });
    const user = await db.setPassword(req.user.id, await bcrypt.hash(next_, 11));
    setSession(res, user); // other devices are signed out, this one stays in
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = { router, requireUser, seedUsers, createAccount, cleanEmail, EMAIL_RE };
