'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('./db');
const { requireUser } = require('./auth');

// What the app is allowed to store, and how much of it.
const KINDS = new Set(['program', 'settings', 'workout', 'bodyweight']);
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_RECORDS = 500;
const MAX_RECORD_BYTES = 300 * 1024;

const router = express.Router();
router.use(rateLimit({ windowMs: 5 * 60 * 1000, limit: 600, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Try again in a few minutes.' } }));
router.use(requireUser);

// Everything that changed on the server since the client's last pull.
router.get('/', async (req, res, next) => {
  try {
    const since = Math.max(0, Number(req.query.since) || 0);
    const records = await db.recordsSince(req.user.id, since);
    res.json({ now: Date.now(), records });
  } catch (err) { next(err); }
});

// Changes made on a device. Each record replaces the stored one only if it is newer.
router.post('/', async (req, res, next) => {
  try {
    const list = req.body && req.body.records;
    if (!Array.isArray(list)) return res.status(400).json({ error: 'Send { records: [...] }.' });
    if (list.length > MAX_RECORDS) return res.status(413).json({ error: 'Too many records in one request.' });
    const clean = [];
    const now = Date.now();
    for (const r of list) {
      if (!r || !KINDS.has(r.kind) || !ID_RE.test(String(r.id))) return res.status(400).json({ error: 'A record has an unknown kind or id.' });
      const updatedAt = Math.floor(Number(r.updatedAt));
      if (!Number.isFinite(updatedAt) || updatedAt <= 0) return res.status(400).json({ error: 'A record is missing updatedAt.' });
      const data = r.deleted ? null : r.data;
      if (!r.deleted && (data === null || typeof data !== 'object')) return res.status(400).json({ error: 'A record is missing its data.' });
      if (Buffer.byteLength(JSON.stringify(data)) > MAX_RECORD_BYTES) return res.status(413).json({ error: 'A record is too large.' });
      // A device clock set in the future must not be able to block later edits.
      clean.push({ kind: r.kind, id: String(r.id), data, updatedAt: Math.min(updatedAt, now + 60 * 1000), deleted: !!r.deleted });
    }
    const written = await db.upsertRecords(req.user.id, clean);
    res.json({ ok: true, written, now: Date.now() });
  } catch (err) { next(err); }
});

module.exports = { router };
