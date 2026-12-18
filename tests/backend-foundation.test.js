'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { loadConfig } = require('../server/config');
const { createApp } = require('../server/app');
const { attachFrontendRoutes } = require('../server/frontend');
const { requireAuth } = require('../server/middleware/require-auth');

async function withServer(app, run) {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('configuration uses safe defaults and validates database settings', () => {
  const config = loadConfig({ NODE_ENV: 'test' });
  assert.equal(config.port, 3000);
  assert.equal(config.databaseName, 'jobtracker');
  assert.equal(config.mongoTls, true);
  assert.equal(config.mongoUri, '');
  assert.throws(() => loadConfig({ PORT: '0' }), /PORT/);
  assert.throws(() => loadConfig({ MONGODB_URI: 'https://not-mongodb.example' }), /MONGODB_URI/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', MONGODB_TLS: 'false' }), /TLS/);
});

test('liveness is available without MongoDB and health responses include security headers', async () => {
  const app = createApp({ config: loadConfig({ NODE_ENV: 'test' }) });
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/health/live`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok', service: 'jobtracker-api' });
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.ok(response.headers.get('x-content-type-options'));
  });
});

test('public auth config exposes only allowlisted SPA values and degrades when unset', async () => {
  const app = createApp({ config: {
    nodeEnv: 'test', oidcIssuerUrl: 'https://tenant.example/', oidcClientId: 'public-spa-id',
    oidcAudience: 'https://jobtracker-api', oidcClientSecret: 'must-not-leak'
  } });
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/config/auth`);
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.deepEqual(JSON.parse(body), {
      configured: true,
      domain: 'tenant.example',
      clientId: 'public-spa-id',
      audience: 'https://jobtracker-api'
    });
    assert.doesNotMatch(body, /must-not-leak|secret/i);
  });

  const unconfiguredApp = createApp({ config: loadConfig({ NODE_ENV: 'test' }) });
  await withServer(unconfiguredApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/config/auth`);
    assert.deepEqual(await response.json(), { configured: false });
  });
});

test('readiness reports unavailable without leaking MongoDB configuration', async () => {
  const config = loadConfig({ NODE_ENV: 'test', MONGODB_URI: 'mongodb+srv://secret-user:secret-pass@example.invalid/db' });
  const app = createApp({ config, getDatabase: async () => { throw new Error('secret connection details'); } });
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/health/ready`);
    const body = await response.text();
    assert.equal(response.status, 503);
    assert.match(body, /database.*unavailable/);
    assert.doesNotMatch(body, /secret|mongodb\+srv|example\.invalid/);
  });
});

test('readiness succeeds after a database ping', async () => {
  const app = createApp({
    config: loadConfig({ NODE_ENV: 'test' }),
    getDatabase: async () => ({ command: async ({ ping }) => ({ ok: ping }) })
  });
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/health/ready`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ready', services: { database: 'ok' } });
  });
});

test('unknown APIs and malformed or oversized JSON fail with safe responses', async () => {
  const app = createApp({ config: loadConfig({ NODE_ENV: 'test' }) });
  await withServer(app, async (baseUrl) => {
    const missing = await fetch(`${baseUrl}/api/v1/private-data`);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: { code: 'NOT_FOUND', message: 'API route not found.' } });

    const malformed = await fetch(`${baseUrl}/api/not-a-route`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{'
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: { code: 'INVALID_JSON', message: 'Request body must contain valid JSON.' } });

    const oversized = await fetch(`${baseUrl}/api/not-a-route`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 'x'.repeat(1_050_000) })
    });
    assert.equal(oversized.status, 413);
    assert.deepEqual(await oversized.json(), { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' } });
  });
});

test('authentication guard accepts only a verified payload subject', () => {
  function makeResponse() {
    return {
      statusCode: 200,
      body: null,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; }
    };
  }

  const authenticatedRequest = { auth: { payload: { sub: 'oidc|user-123' } } };
  const successResponse = makeResponse();
  let nextCalled = false;
  requireAuth(authenticatedRequest, successResponse, () => { nextCalled = true; });
  assert.equal(authenticatedRequest.userId, 'oidc|user-123');
  assert.equal(nextCalled, true);

  for (const invalidRequest of [
    {},
    { auth: {} },
    { auth: { sub: 'unverified|user-123' } },
    { auth: { payload: {} } },
    { auth: { payload: { sub: '' } } },
    { auth: { payload: { sub: '   ' } } },
    { auth: { payload: { sub: 123 } } }
  ]) {
    const response = makeResponse();
    let invalidNextCalled = false;
    requireAuth(invalidRequest, response, () => { invalidNextCalled = true; });
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.body, { error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });
    assert.equal(invalidNextCalled, false);
    assert.equal(invalidRequest.userId, undefined);
  }
});

test('local runner serves the existing frontend files without exposing the project root', async () => {
  const app = attachFrontendRoutes(createApp({ config: loadConfig({ NODE_ENV: 'test' }) }));
  await withServer(app, async (baseUrl) => {
    const home = await fetch(`${baseUrl}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /JobTracker/);
    assert.equal(home.headers.get('content-security-policy'), null, 'current inline bootstrap and Tailwind CDN must continue to run in local preview');

    const css = await fetch(`${baseUrl}/css/style.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /text\/css/);

    const js = await fetch(`${baseUrl}/js/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);

    const privateConfig = await fetch(`${baseUrl}/.env.example`);
    assert.equal(privateConfig.status, 404);
  });
});
