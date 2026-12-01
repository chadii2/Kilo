'use strict';
// End-to-end checks of the API against an in-memory database: npm test
// Uses an in-memory SQLite database by default. To run the same checks against Postgres:
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/kilo_test npm test   (use an empty database)
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else { delete process.env.DATABASE_URL; process.env.SQLITE_FILE = ':memory:'; }
process.env.SESSION_SECRET = 'test-secret';
process.env.SEED_USERS = 'seeded@example.com:seed-password-1';

const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../server/db');

let server, base;
const jar = {};
async function call(who, method, url, body) {
  const res = await fetch(base + url, {
    method,
    headers: Object.assign({ 'Content-Type': 'application/json' }, jar[who] ? { Cookie: jar[who] } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  const set = res.headers.get('set-cookie');
  if (set) jar[who] = set.split(';')[0];
  let json = null;
  try { json = await res.json(); } catch (e) { /* not json */ }
  return { status: res.status, json };
}

test.before(async () => {
  await db.init();
  const { createApp } = require('../server/index');
  await require('../server/auth').seedUsers();
  server = createApp().listen(0);
  base = 'http://127.0.0.1:' + server.address().port;
});
test.after(async () => { server.close(); await db.close(); });

test('health check and app shell are served', async () => {
  assert.equal((await call('x', 'GET', '/healthz')).json.ok, true);
  const page = await fetch(base + '/');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<div id="app">/);
});

test('Neon-style connection strings are understood', () => {
  const url = 'postgresql://alex:secret@ep-cool-darkness-a1b2c3d4-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require';
  const cfg = db.pgConfig(url);
  assert.match(cfg.connectionString, /sslmode=verify-full&channel_binding=require$/);
  assert.equal(cfg.enableChannelBinding, true);
  assert.equal(cfg.ssl, undefined, 'TLS comes from the URL itself');
  const parsed = require('pg-connection-string').parse(cfg.connectionString);
  assert.equal(parsed.host, 'ep-cool-darkness-a1b2c3d4-pooler.eu-central-1.aws.neon.tech');
  assert.ok(parsed.ssl, 'the connection is encrypted');
  // A dropped connection is retried; a wrong query is not.
  assert.equal(db.isTransient(new Error('Connection terminated unexpectedly')), true);
  assert.equal(db.isTransient(Object.assign(new Error('x'), { code: '57P01' })), true);
  assert.equal(db.isTransient(Object.assign(new Error('duplicate key'), { code: '23505' })), false);
});

test('sync needs a signed-in user', async () => {
  assert.equal((await call('nobody', 'GET', '/api/sync')).status, 401);
});

test('create an account, sign in, change password', async () => {
  assert.equal((await call('a', 'POST', '/api/auth/register', { email: 'bad', password: 'longenough' })).status, 400);
  assert.equal((await call('a', 'POST', '/api/auth/register', { email: 'a@example.com', password: 'short' })).status, 400);
  const reg = await call('a', 'POST', '/api/auth/register', { email: 'A@Example.com', name: 'Ada', password: 'correct horse' });
  assert.equal(reg.status, 201);
  assert.equal(reg.json.user.email, 'a@example.com');
  assert.equal((await call('a', 'GET', '/api/auth/me')).json.user.name, 'Ada');
  assert.equal((await call('dup', 'POST', '/api/auth/register', { email: 'a@example.com', password: 'another one' })).status, 409);
  assert.equal((await call('b', 'POST', '/api/auth/login', { email: 'a@example.com', password: 'wrong password' })).status, 401);
  assert.equal((await call('b', 'POST', '/api/auth/login', { email: 'a@example.com', password: 'correct horse' })).status, 200);
  // Changing the password on device A signs device B out.
  assert.equal((await call('a', 'POST', '/api/auth/password', { current: 'nope', next: 'brand new pass' })).status, 400);
  assert.equal((await call('a', 'POST', '/api/auth/password', { current: 'correct horse', next: 'brand new pass' })).status, 200);
  assert.equal((await call('a', 'GET', '/api/auth/me')).status, 200);
  assert.equal((await call('b', 'GET', '/api/auth/me')).status, 401);
  assert.equal((await call('b', 'POST', '/api/auth/login', { email: 'a@example.com', password: 'brand new pass' })).status, 200);
});

test('seeded accounts can sign in', async () => {
  assert.equal((await call('s', 'POST', '/api/auth/login', { email: 'seeded@example.com', password: 'seed-password-1' })).status, 200);
});

test('records sync between two devices, newest edit wins, users are isolated', async () => {
  const t = Date.now();
  const w = { kind: 'workout', id: 'w1', data: { dayName: 'Legs', n: 1 }, updatedAt: t };
  assert.equal((await call('a', 'POST', '/api/sync', { records: [w] })).json.written, 1);
  const pull = await call('b', 'GET', '/api/sync?since=0');
  assert.equal(pull.json.records.length, 1);
  assert.deepEqual(pull.json.records[0].data, { dayName: 'Legs', n: 1 });
  const cursor = pull.json.records[0].srvAt;
  // An older edit must not overwrite a newer one.
  assert.equal((await call('b', 'POST', '/api/sync', { records: [{ ...w, data: { n: 0 }, updatedAt: t - 5000 }] })).json.written, 0);
  assert.equal((await call('b', 'POST', '/api/sync', { records: [{ ...w, data: { n: 2 }, updatedAt: t + 5 }] })).json.written, 1);
  const again = await call('a', 'GET', '/api/sync?since=' + cursor);
  assert.equal(again.json.records.length, 1);
  assert.equal(again.json.records[0].data.n, 2);
  // Deleting is a record too.
  await call('a', 'POST', '/api/sync', { records: [{ kind: 'workout', id: 'w1', deleted: true, updatedAt: t + 10 }] });
  assert.equal((await call('b', 'GET', '/api/sync?since=0')).json.records[0].deleted, true);
  // Another user sees nothing of this.
  assert.equal((await call('s', 'GET', '/api/sync?since=0')).json.records.length, 0);
  // Bad input is refused.
  assert.equal((await call('a', 'POST', '/api/sync', { records: [{ kind: 'nope', id: 'x', data: {}, updatedAt: t }] })).status, 400);
  assert.equal((await call('a', 'POST', '/api/sync', { records: [{ kind: 'workout', id: 'bad id!', data: {}, updatedAt: t }] })).status, 400);
});

test('sign out ends the session', async () => {
  await call('a', 'POST', '/api/auth/logout');
  assert.equal((await call('a', 'GET', '/api/auth/me')).status, 401);
});
