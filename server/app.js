'use strict';

const express = require('express');
const helmet = require('helmet');
const { loadConfig } = require('./config');
const { getMongoDatabase } = require('./database');
const { createVerifyAuth0Token } = require('./middleware/verify-auth0-token');
const { requireAuth } = require('./middleware/require-auth');
const { createApplicationsRepository } = require('./repositories/applications');
const { validateApplication } = require('./validation/applications');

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

  // Deliberately return an allowlist of public SPA settings only. Never expose
  // the full server config or OIDC_CLIENT_SECRET to browser code.
  app.get('/api/v1/config/auth', (req, res) => {
    const configured = Boolean(config.oidcIssuerUrl && config.oidcClientId && config.oidcAudience);
    return res.status(200).json({
      configured,
      ...(configured ? {
        domain: new URL(config.oidcIssuerUrl).host,
        clientId: config.oidcClientId,
        audience: config.oidcAudience
      } : {})
    });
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

  const authenticate = (req, res, next) => {
    if (!verifyAccessToken) {
      return res.status(503).json({ error: { code: 'AUTH_NOT_CONFIGURED', message: 'Authentication is not configured.' } });
    }
    return verifyAccessToken(req, res, next);
  };
  const withApplicationsRepository = async (res, next, run) => {
    try {
      const database = await getDatabase();
      return await run(createApplicationsRepository(database));
    } catch (error) {
      return next(error);
    }
  };
  const authChain = [authenticate, requireAuth];
  const decodeCursor = (raw) => {
    if (typeof raw !== 'string' || !raw || raw.length > 512) return null;
    try {
      const decoded = Buffer.from(raw, 'base64url').toString('utf8');
      const value = JSON.parse(decoded);
      if (!value || Object.keys(value).sort().join(',') !== 'id,updatedAt' || typeof value.updatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.updatedAt) || Number.isNaN(Date.parse(value.updatedAt)) || !/^[a-f\d]{24}$/i.test(value.id)) return null;
      return { updatedAt: new Date(value.updatedAt), id: require('mongodb').ObjectId.createFromHexString(value.id) };
    } catch { return null; }
  };
  const encodeCursor = (item) => Buffer.from(JSON.stringify({ updatedAt: item.updatedAt.toISOString(), id: String(item._id) })).toString('base64url');
  const validApplicationId = (req, res, next) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: { code: 'INVALID_ID', message: 'Application ID must be a valid identifier.' } });
    }
    return next();
  };

  app.get('/api/v1/applications', ...authChain, async (req, res, next) => {
    if (Array.isArray(req.query.limit) || Array.isArray(req.query.cursor)) return res.status(400).json({ error: { code: 'INVALID_QUERY', message: 'limit and cursor must each be supplied once.' } });
    const rawLimit = req.query.limit;
    const limit = rawLimit === undefined ? 50 : Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      return res.status(400).json({ error: { code: 'INVALID_QUERY', message: 'limit must be an integer from 1 to 100.' } });
    }
    let cursor;
    if (req.query.cursor !== undefined) {
      cursor = decodeCursor(req.query.cursor);
      if (!cursor) return res.status(400).json({ error: { code: 'INVALID_CURSOR', message: 'cursor must be a valid pagination cursor.' } });
    }
    return withApplicationsRepository(res, next, async (repository) => {
      const rows = await repository.listByUser(req.userId, { limit, cursor });
      const hasMore = rows.length > limit;
      const items = hasMore ? rows.slice(0, limit) : rows;
      const nextCursor = hasMore && items.length ? encodeCursor(items[items.length - 1]) : null;
      return res.status(200).json({ applications: items, nextCursor });
    });
  });

  app.post('/api/v1/applications', ...authChain, async (req, res, next) => {
    const result = validateApplication(req.body);
    if (result.error) return res.status(400).json({ error: { code: 'INVALID_APPLICATION', message: result.error } });
    return withApplicationsRepository(res, next, async (repository) => {
      const application = await repository.createForUser(req.userId, result.value);
      return res.status(201).json({ application });
    });
  });

  app.get('/api/v1/applications/:id', ...authChain, validApplicationId, async (req, res, next) => {
    return withApplicationsRepository(res, next, async (repository) => {
      const application = await repository.findByIdForUser(req.userId, req.params.id);
      if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } });
      return res.status(200).json({ application });
    });
  });

  app.patch('/api/v1/applications/:id', ...authChain, validApplicationId, async (req, res, next) => {
    const result = validateApplication(req.body, { partial: true });
    if (result.error) return res.status(400).json({ error: { code: 'INVALID_APPLICATION', message: result.error } });
    return withApplicationsRepository(res, next, async (repository) => {
      const application = await repository.updateByIdForUser(req.userId, req.params.id, result.value);
      if (!application) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } });
      return res.status(200).json({ application });
    });
  });

  app.delete('/api/v1/applications/:id', ...authChain, validApplicationId, async (req, res, next) => {
    return withApplicationsRepository(res, next, async (repository) => {
      const deleted = await repository.deleteByIdForUser(req.userId, req.params.id);
      if (!deleted) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Application not found.' } });
      return res.status(204).end();
    });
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
