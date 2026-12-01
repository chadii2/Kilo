'use strict';
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const db = require('./db');

const PROD = process.env.NODE_ENV === 'production';
const PUBLIC = path.join(__dirname, '..', 'public');

function createApp() {
  const auth = require('./auth');
  const sync = require('./sync');
  const app = express();
  app.set('trust proxy', 1); // Render terminates TLS in front of the app
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'"],
        // Exercise photos that are not bundled load from the public-domain free-exercise-db repo.
        'img-src': ["'self'", 'data:', 'blob:', 'https://raw.githubusercontent.com'],
        'connect-src': ["'self'", 'https://raw.githubusercontent.com'],
        'font-src': ["'self'"],
        'worker-src': ["'self'"],
        'manifest-src': ["'self'"],
        'object-src': ["'none'"],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': PROD ? [] : null
      }
    },
    crossOriginEmbedderPolicy: false
  }));
  app.use(compression());

  app.get('/healthz', (req, res) => res.json({ ok: true, db: db.driverName }));

  app.use('/api', express.json({ limit: '4mb' }), cookieParser(), (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api/auth', auth.router);
  app.use('/api/sync', sync.router);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  // The service worker and the page shell must never be cached by the browser's HTTP cache,
  // otherwise app updates would not reach installed phones.
  app.use(express.static(PUBLIC, {
    index: 'index.html',
    setHeaders(res, file) {
      const rel = path.relative(PUBLIC, file).split(path.sep).join('/');
      if (rel === 'sw.js' || rel === 'index.html' || rel === 'manifest.webmanifest') res.setHeader('Cache-Control', 'no-cache');
      else if (rel.startsWith('img/') || rel.startsWith('fonts/') || rel.startsWith('icons/')) res.setHeader('Cache-Control', 'public, max-age=2592000');
      else res.setHeader('Cache-Control', 'no-cache');
    }
  }));
  // Anything else is the single-page app.
  app.get('*', (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(PUBLIC, 'index.html')); });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'That request is too large.' });
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'That request could not be read.' });
    console.error('[error]', err);
    res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
  });
  return app;
}

async function start() {
  await db.init();
  const auth = require('./auth');
  await auth.seedUsers();
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  return new Promise((resolve) => {
    const server = app.listen(port, '0.0.0.0', () => {
      console.log(`Kilo is running on port ${port} (${db.driverName})`);
      resolve(server);
    });
  });
}

if (require.main === module) {
  start().catch((err) => { console.error('Could not start:', err); process.exit(1); });
}

module.exports = { createApp, start };
