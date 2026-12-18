'use strict';

const express = require('express');
const helmet = require('helmet');
const { loadConfig } = require('./config');
const { getMongoDatabase } = require('./database');
const { createVerifyAuth0Token } = require('./middleware/verify-auth0-token');
const { requireAuth } = require('./middleware/require-auth');

function createApp(options = {}) {
  const config = options.config || loadConfig();
  const getDatabase = options.getDatabase || (() => getMongoDatabase(config));
  const app = express();
  const verifyAccessToken = options.verifyAccessToken || createVerifyAuth0Token(config);

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '1mb', strict: true }));

  app.get('/api/v1/health/live', (req, res) => {
    res.status(200).json({ status: 'ok', service: 'jobtracker-api' });
  });

  app.get('/api/v1/health/ready', async (req, res, next) => {
    try {
      const database = await getDatabase();
      await database.command({ ping: 1 });
      return res.status(200).json({ status: 'ready', services: { database: 'ok' } });
    } catch (error) {
      // Do not expose connection strings, provider errors, or database details.
      return res.status(503).json({ status: 'not_ready', services: { database: 'unavailable' } });
    }
  });

  app.get('/api/v1/auth/me', (req, res, next) => {
    if (!verifyAccessToken) {
      return res.status(503).json({ error: { code: 'AUTH_NOT_CONFIGURED', message: 'Authentication is not configured.' } });
    }
    return verifyAccessToken(req, res, next);
  }, requireAuth, (req, res) => {
    res.status(200).json({ user: { sub: req.userId } });
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const isUnauthorized = error.status === 401 || error.statusCode === 401;
    const status = isUnauthorized ? 401 : error.status === 413 ? 413 : error instanceof SyntaxError && error.status === 400 ? 400 : 500;
    const code = isUnauthorized ? 'UNAUTHENTICATED' : status === 413 ? 'PAYLOAD_TOO_LARGE' : status === 400 ? 'INVALID_JSON' : 'INTERNAL_ERROR';
    const message = isUnauthorized ? 'A valid access token is required.' : status === 413 ? 'Request body is too large.' : status === 400 ? 'Request body must contain valid JSON.' : 'An unexpected server error occurred.';
    if (isUnauthorized && error.headers && error.headers['WWW-Authenticate']) {
      res.setHeader('WWW-Authenticate', error.headers['WWW-Authenticate']);
    }
    return res.status(status).json({ error: { code, message } });
  });

  return app;
}

module.exports = { createApp };
