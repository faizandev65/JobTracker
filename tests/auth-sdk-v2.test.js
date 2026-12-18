'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('Auth0 SPA SDK v2 factory is read from window.auth0', async () => {
  const handlers = {};
  const elements = Object.fromEntries(['auth-status', 'auth-error', 'auth-login-btn', 'auth-signup-btn', 'auth-logout-btn'].map((id) => [id, {
    textContent: '', disabled: false,
    classList: { toggle() {} },
    addEventListener() {}
  }]));
  const sdkOptions = [];
  const context = {
    window: {
      location: { origin: 'http://localhost:3000', pathname: '/' },
      auth0: {
        async createAuth0Client(options) {
          sdkOptions.push(options);
          return { async isAuthenticated() { return false; } };
        }
      }
    },
    document: {
      getElementById(id) { return elements[id]; },
      addEventListener(event, handler) { handlers[event] = handler; }
    },
    fetch: async () => ({ ok: true, json: async () => ({ configured: true, domain: 'tenant.example', clientId: 'public-client-id', audience: 'https://jobtracker-api' }) }),
    URLSearchParams,
    console
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/auth.js'), 'utf8'), context);
  await handlers.DOMContentLoaded();
  assert.equal(sdkOptions.length, 1);
  assert.equal(sdkOptions[0].domain, 'tenant.example');
  assert.equal(sdkOptions[0].clientId, 'public-client-id');
  assert.deepEqual(JSON.parse(JSON.stringify(sdkOptions[0].authorizationParams)), {
    redirect_uri: 'http://localhost:3000/',
    audience: 'https://jobtracker-api'
  });
  assert.equal(elements['auth-status'].textContent, 'Not signed in. You can continue using JobTracker locally.');
  assert.equal(elements['auth-login-btn'].disabled, false);
});
