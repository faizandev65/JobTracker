'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { generateKeyPairSync, sign } = require('node:crypto');
const { createApp } = require('../server/app');

const audience = 'https://jobtracker-api';
const subject = 'auth0|test-user-123';
const keyId = 'jobtracker-test-key';
const keyPair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicKey = keyPair.publicKey.export({ format: 'jwk' });
let issuer;
let issuerServer;

function respondJson(res, value) {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
}

test.before(async () => {
  issuerServer = createServer((req, res) => {
    if (req.url === '/.well-known/openid-configuration') {
      return respondJson(res, {
        issuer,
        jwks_uri: new URL('jwks', issuer).toString(),
        id_token_signing_alg_values_supported: ['RS256']
      });
    }
    if (req.url === '/jwks') {
      return respondJson(res, {
        keys: [{ kty: publicKey.kty, n: publicKey.n, e: publicKey.e, use: 'sig', alg: 'RS256', kid: keyId }]
      });
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => issuerServer.listen(0, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${issuerServer.address().port}/`;
});

test.after(async () => {
  if (issuerServer?.listening) {
    await new Promise((resolve, reject) => issuerServer.close((error) => error ? reject(error) : resolve()));
  }
});

function makeToken({ tokenAudience = audience, tokenSubject = subject, signingKey = keyPair.privateKey } = {}) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'RS256', typ: 'JWT', kid: keyId });
  const now = Math.floor(Date.now() / 1000);
  const payload = encode({
    iss: issuer,
    aud: tokenAudience,
    sub: tokenSubject,
    iat: now,
    exp: now + 300
  });
  const signingInput = `${header}.${payload}`;
  const signature = sign('RSA-SHA256', Buffer.from(signingInput), signingKey).toString('base64url');
  return `${signingInput}.${signature}`;
}

async function withApi(run) {
  const app = createApp({
    config: { nodeEnv: 'test', oidcIssuerUrl: issuer, oidcAudience: audience }
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test('protected identity endpoint accepts a valid Auth0-style RS256 access token', async () => {
  await withApi(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${makeToken()}` }
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { user: { sub: subject } });
  });
});

test('protected identity endpoint rejects a missing access token', async () => {
  await withApi(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      error: { code: 'UNAUTHENTICATED', message: 'A valid access token is required.' }
    });
  });
});

test('protected identity endpoint rejects a malformed access token', async () => {
  await withApi(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: 'Bearer definitely-not-a-jwt' }
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      error: { code: 'UNAUTHENTICATED', message: 'A valid access token is required.' }
    });
  });
});

test('protected identity endpoint rejects a token signed by an unknown key', async () => {
  const untrustedKeyPair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  await withApi(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${makeToken({ signingKey: untrustedKeyPair.privateKey })}` }
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      error: { code: 'UNAUTHENTICATED', message: 'A valid access token is required.' }
    });
  });
});

test('protected identity endpoint rejects a token for the wrong audience', async () => {
  await withApi(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${makeToken({ tokenAudience: 'https://some-other-api' })}` }
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      error: { code: 'UNAUTHENTICATED', message: 'A valid access token is required.' }
    });
  });
});
