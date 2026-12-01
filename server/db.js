'use strict';
/*
 * Data layer. Two interchangeable back ends behind one small API:
 *   - Postgres when DATABASE_URL is set (Render, Neon, Supabase, ...)
 *   - a local SQLite file otherwise (handy for `npm start` on your own machine)
 */
const path = require('path');
const fs = require('fs');

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     email TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL DEFAULT '',
     password_hash TEXT NOT NULL,
     token_version INTEGER NOT NULL DEFAULT 0,
     created_at BIGINT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS records (
     user_id TEXT NOT NULL,
     kind TEXT NOT NULL,
     id TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at BIGINT NOT NULL,
     srv_at BIGINT NOT NULL,
     deleted INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (user_id, kind, id)
   )`,
  'CREATE INDEX IF NOT EXISTS records_user_srv ON records (user_id, srv_at)'
];

let driver = null;

// Connection settings for a Postgres URL, tuned for serverless Postgres (Neon and similar),
// where the database goes to sleep when idle and drops its connections.
function pgConfig(url) {
  // pg treats sslmode=require as verify-full and prints a warning about it; ask for
  // verify-full outright: same checks (encrypted, certificate verified), no warning.
  const connectionString = url.replace(/([?&]sslmode=)require\b/, '$1verify-full');
  const cfg = {
    connectionString,
    max: 5,
    idleTimeoutMillis: 10000,       // do not hold connections the database is about to drop
    connectionTimeoutMillis: 20000, // leave time for a sleeping database to wake
    keepAlive: true
  };
  if (/[?&]channel_binding=require\b/.test(url)) cfg.enableChannelBinding = true;
  // Hosted Postgres whose URL carries no sslmode (for example Render's external URL).
  if (process.env.DATABASE_SSL === 'true' && !/[?&]sslmode=/.test(url)) cfg.ssl = { rejectUnauthorized: false };
  return cfg;
}

// Errors that mean "the connection went away", not "the query is wrong": worth one more try.
const RETRY_CODES = new Set(['57P01', '57P02', '57P03', '08000', '08001', '08003', '08004', '08006', '53300']);
const RETRY_TEXT = /Connection terminated|ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|EAI_AGAIN|timeout exceeded when trying to connect|terminating connection|database system is (starting up|shutting down)/i;
const isTransient = (err) => !!err && (RETRY_CODES.has(err.code) || RETRY_TEXT.test(String(err.message || '')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pgDriver(url) {
  const { Pool } = require('pg');
  const pool = new Pool(pgConfig(url));
  pool.on('error', (err) => console.error('[db] idle connection dropped:', err.message));
  const toPg = (sql) => { let n = 0; return sql.replace(/\?/g, () => '$' + (++n)); };
  async function query(sql, params) {
    const text = toPg(sql);
    for (let attempt = 0; ; attempt++) {
      try { return await pool.query(text, params); } catch (err) {
        if (attempt >= 2 || !isTransient(err)) throw err;
        await sleep(400 * (attempt + 1));
      }
    }
  }
  return {
    name: 'postgres',
    async run(sql, params = []) { return (await query(sql, params)).rowCount; },
    async all(sql, params = []) { return (await query(sql, params)).rows; },
    async close() { await pool.end(); }
  };
}

function sqliteDriver(file) {
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch (e) {
    throw new Error('No DATABASE_URL is set, and the built-in SQLite needs Node 22.13 or newer. Set DATABASE_URL to a Postgres database, or upgrade Node.');
  }
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  return {
    name: 'sqlite',
    async run(sql, params = []) { const r = db.prepare(sql).run(...params); return Number(r.changes); },
    async all(sql, params = []) { return db.prepare(sql).all(...params); },
    async close() { db.close(); }
  };
}

async function init() {
  if (driver) return driver;
  if (process.env.DATABASE_URL) {
    driver = pgDriver(process.env.DATABASE_URL);
  } else {
    const file = process.env.SQLITE_FILE || path.join(__dirname, '..', '.data', 'kilo.sqlite');
    driver = sqliteDriver(file);
  }
  for (const sql of SCHEMA) await driver.run(sql);
  return driver;
}

const num = (v) => (v == null ? v : Number(v));
const userRow = (r) => r && {
  id: r.id, email: r.email, name: r.name, passwordHash: r.password_hash,
  tokenVersion: num(r.token_version), createdAt: num(r.created_at)
};

async function countUsers() {
  const rows = await driver.all('SELECT COUNT(*) AS n FROM users');
  return Number(rows[0].n);
}
async function getUserByEmail(email) {
  const rows = await driver.all('SELECT * FROM users WHERE email = ?', [email]);
  return userRow(rows[0]);
}
async function getUserById(id) {
  const rows = await driver.all('SELECT * FROM users WHERE id = ?', [id]);
  return userRow(rows[0]);
}
async function createUser({ id, email, name, passwordHash }) {
  await driver.run(
    'INSERT INTO users (id, email, name, password_hash, token_version, created_at) VALUES (?, ?, ?, ?, 0, ?)',
    [id, email, name || '', passwordHash, Date.now()]
  );
  return getUserById(id);
}
async function setPassword(id, passwordHash) {
  await driver.run('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [passwordHash, id]);
  return getUserById(id);
}

// Server-side sequence used to answer "what changed since my last pull?".
// Strictly increasing inside this process, and close to wall-clock time.
let lastSeq = 0;
function nextSeq() { lastSeq = Math.max(Date.now(), lastSeq + 1); return lastSeq; }

async function recordsSince(userId, since) {
  const rows = await driver.all(
    'SELECT kind, id, data, updated_at, srv_at, deleted FROM records WHERE user_id = ? AND srv_at > ? ORDER BY srv_at ASC LIMIT 5000',
    [userId, since]
  );
  return rows.map((r) => ({
    kind: r.kind, id: r.id, data: JSON.parse(r.data),
    updatedAt: num(r.updated_at), srvAt: num(r.srv_at), deleted: !!num(r.deleted)
  }));
}

// Last write wins, decided by the client's updatedAt for each record.
async function upsertRecords(userId, records) {
  let written = 0;
  for (const r of records) {
    written += await driver.run(
      `INSERT INTO records (user_id, kind, id, data, updated_at, srv_at, deleted)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, kind, id) DO UPDATE SET
         data = excluded.data, updated_at = excluded.updated_at, srv_at = excluded.srv_at, deleted = excluded.deleted
       WHERE records.updated_at <= excluded.updated_at`,
      [userId, r.kind, r.id, JSON.stringify(r.data == null ? null : r.data), r.updatedAt, nextSeq(), r.deleted ? 1 : 0]
    );
  }
  return written;
}

async function close() { if (driver) { await driver.close(); driver = null; } }

module.exports = {
  pgConfig, isTransient,
  init, close, countUsers, getUserByEmail, getUserById, createUser, setPassword, recordsSince, upsertRecords,
  get driverName() { return driver ? driver.name : null; }
};
