'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function makeClient({ token = 'test-access-token', tokenError, fetchImpl } = {}) {
  const calls = [];
  const window = {
    JobTrackerAuth: {
      async getAccessToken() {
        if (tokenError) throw tokenError;
        return token;
      }
    }
  };
  const context = {
    window,
    URLSearchParams,
    fetch: async (...args) => {
      calls.push(args);
      return fetchImpl ? fetchImpl(...args) : { ok: true, status: 200, json: async () => ({}) };
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../js/api.js'), 'utf8'), context);
  return { api: window.JobTrackerApi, calls };
}

test('API client sends Auth0 bearer tokens and normalizes Mongo _id without dropping fields', async () => {
  const { api, calls } = makeClient({ fetchImpl: async () => ({
    ok: true, status: 200,
    json: async () => ({ applications: [{ _id: 'mongo-id', id: 'legacy-id', company: 'Example', events: [{ id: 'event-1' }], interviews: [], activity: [], userId: 'auth0|user' }], nextCursor: 'next-page' })
  }) });
  const response = await api.listApplications({ limit: 25, cursor: 'opaque cursor' });
  assert.equal(calls[0][0], '/api/v1/applications?limit=25&cursor=opaque+cursor');
  assert.equal(calls[0][1].headers.authorization, 'Bearer test-access-token');
  assert.equal(response.applications[0].id, 'mongo-id');
  assert.equal(response.applications[0]._id, 'mongo-id');
  assert.equal(response.applications[0].company, 'Example');
  assert.equal(response.applications[0].userId, 'auth0|user');
  assert.equal(response.applications[0].events[0].id, 'event-1');
  assert.equal(response.nextCursor, 'next-page');
});

test('API client supports the existing create, read, patch, and delete routes', async () => {
  const { api, calls } = makeClient();
  await api.createApplication({ company: 'Example' });
  await api.getApplication('some/id');
  await api.updateApplication('mongo-id', { notes: 'Updated' });
  await api.deleteApplication('mongo-id');
  assert.deepEqual(calls.map(([url, options]) => [url, options.method]), [
    ['/api/v1/applications', 'POST'],
    ['/api/v1/applications/some%2Fid', 'GET'],
    ['/api/v1/applications/mongo-id', 'PATCH'],
    ['/api/v1/applications/mongo-id', 'DELETE']
  ]);
  assert.equal(calls[0][1].headers['content-type'], 'application/json');
  assert.equal(calls[0][1].body, JSON.stringify({ company: 'Example' }));
  assert.equal(calls[3][1].body, undefined);
});

test('API client maps expired sessions and network failures to safe retry information', async () => {
  const expired = makeClient({ tokenError: { error: 'login_required' } });
  await assert.rejects(expired.api.listApplications(), (error) => error.code === 'SESSION_EXPIRED' && error.status === 401 && /log in again/i.test(error.message));

  const offline = makeClient({ fetchImpl: async () => { throw new TypeError('private network detail'); } });
  await assert.rejects(offline.api.listApplications(), (error) => error.code === 'NETWORK_ERROR' && error.retryable && !error.message.includes('private network detail'));
});

test('API client safely maps HTTP failures and handles successful delete responses', async () => {
  const invalid = makeClient({ fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ error: { code: 'INVALID_APPLICATION', message: 'Company is required.' } }) }) });
  await assert.rejects(invalid.api.createApplication({}), (error) => error.code === 'INVALID_APPLICATION' && error.status === 400 && error.message === 'Company is required.');

  const denied = makeClient({ fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ error: { code: 'UNAUTHENTICATED', message: 'Sensitive detail must not leak.' } }) }) });
  await assert.rejects(denied.api.listApplications(), (error) => error.code === 'SESSION_EXPIRED' && !error.message.includes('Sensitive detail'));

  const removed = makeClient({ fetchImpl: async () => ({ ok: true, status: 204 }) });
  assert.equal(await removed.api.deleteApplication('mongo-id'), null);
});
