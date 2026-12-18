'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { createApp } = require('../server/app');

function memoryDatabase({ fail = false } = {}) {
  const records = new Map();
  const collection = {
    async createIndex() { return 'index'; },
    find(filter) {
      let rows = [...records.values()].filter((item) => item.userId === filter.userId && (!filter.updatedAt || item.updatedAt < filter.updatedAt.$lt));
      return { sort() { rows.sort((a, b) => b.updatedAt - a.updatedAt || String(b._id).localeCompare(String(a._id))); return this; }, limit(n) { this.rows = rows.slice(0, n); return this; }, async toArray() { if (fail) throw Error('database secret'); return this.rows || rows; } };
    },
    async insertOne(doc) { if (fail) throw Error('database secret'); records.set(String(doc._id), doc); return { insertedId: doc._id }; },
    async findOne(filter) { if (fail) throw Error('database secret'); const doc = records.get(String(filter._id)); return doc?.userId === filter.userId ? doc : null; },
    async findOneAndUpdate(filter, update) {
      if (fail) throw Error('database secret');
      const doc = records.get(String(filter._id));
      if (!doc || doc.userId !== filter.userId) return { value: null };
      Object.assign(doc, update.$set);
      return { value: doc };
    },
    async deleteOne(filter) { if (fail) throw Error('database secret'); const doc = records.get(String(filter._id)); if (!doc || doc.userId !== filter.userId) return { deletedCount: 0 }; records.delete(String(filter._id)); return { deletedCount: 1 }; }
  };
  return { records, collection(name) { assert.equal(name, 'applications'); return collection; } };
}

async function startApp(options = {}) {
  const database = options.database || memoryDatabase();
  const app = createApp({
    config: { nodeEnv: 'test', oidcIssuerUrl: 'https://issuer.example/', oidcAudience: 'https://api.example' },
    getDatabase: async () => database,
    verifyAccessToken(req, res, next) {
      if (req.headers.authorization === 'Bearer valid-user-a') req.auth = { payload: { sub: 'auth0|user-a' } };
      else if (req.headers.authorization === 'Bearer valid-user-b') req.auth = { payload: { sub: 'auth0|user-b' } };
      else return next(Object.assign(Error('invalid'), { status: 401 }));
      return next();
    }
  });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v1/applications`;
  return { base, database, close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())) };
}

const validBody = { company: 'Example Co', role: 'Engineer', dateApplied: '2026-12-17', status: 'Applied', events: [], interviews: [], activity: [] };

test('application CRUD is authenticated, owner-scoped, and ignores client ownership', async () => {
  const ctx = await startApp();
  try {
    const unauthenticated = await fetch(ctx.base);
    assert.equal(unauthenticated.status, 401);

    const createdResponse = await fetch(ctx.base, { method: 'POST', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, userId: 'auth0|user-b' }) });
    assert.equal(createdResponse.status, 201);
    const { application } = await createdResponse.json();
    assert.equal(application.userId, 'auth0|user-a');
    const id = application._id;

    const listA = await fetch(ctx.base, { headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal((await listA.json()).applications.length, 1);
    const listB = await fetch(ctx.base, { headers: { authorization: 'Bearer valid-user-b' } });
    assert.equal((await listB.json()).applications.length, 0);
    const hiddenRead = await fetch(`${ctx.base}/${id}`, { headers: { authorization: 'Bearer valid-user-b' } });
    assert.equal(hiddenRead.status, 404);

    const invalidId = await fetch(`${ctx.base}/not-an-object-id`, { headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal(invalidId.status, 400);
    const read = await fetch(`${ctx.base}/${id}`, { headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal(read.status, 200);

    const patch = await fetch(`${ctx.base}/${id}`, { method: 'PATCH', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ notes: 'Updated', userId: 'auth0|user-b' }) });
    assert.equal(patch.status, 200);
    assert.equal((await patch.json()).application.userId, 'auth0|user-a');
    const validPatch = await fetch(`${ctx.base}/${id}`, { method: 'PATCH', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ notes: 'Updated' }) });
    assert.equal((await validPatch.json()).application.notes, 'Updated');

    const deleteOther = await fetch(`${ctx.base}/${id}`, { method: 'DELETE', headers: { authorization: 'Bearer valid-user-b' } });
    assert.equal(deleteOther.status, 404);
    const deleted = await fetch(`${ctx.base}/${id}`, { method: 'DELETE', headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal(deleted.status, 204);
  } finally { await ctx.close(); }
});

test('application routes validate required, status, date, and nested records', async () => {
  const ctx = await startApp();
  try {
    for (const body of [
      { ...validBody, company: '' },
      { ...validBody, status: 'In progress' },
      { ...validBody, dateApplied: '2026-02-30' },
      { ...validBody, events: [{ type: 'interview', date: 'bad-date' }] },
      { ...validBody, interviews: [{ result: 'Unknown' }] },
      { ...validBody, extra: true }
    ]) {
      const response = await fetch(ctx.base, { method: 'POST', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify(body) });
      assert.equal(response.status, 400);
    }
    const list = await fetch(`${ctx.base}?limit=1000`, { headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal(list.status, 400);
    const repeatedLimit = await fetch(`${ctx.base}?limit=1&limit=2`, { headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal(repeatedLimit.status, 400);
    const repeatedCursor = await fetch(`${ctx.base}?cursor=x&cursor=y`, { headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal(repeatedCursor.status, 400);
    const malformedCursor = await fetch(`${ctx.base}?cursor=bad`, { headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal(malformedCursor.status, 400);
    const emptyPatch = await fetch(`${ctx.base}/0123456789abcdef01234567`, { method: 'PATCH', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ userId: 'ignored' }) });
    assert.equal(emptyPatch.status, 400);
    const malformedDate = await fetch(ctx.base, { method: 'POST', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, dateApplied: '12/17/2026' }) });
    assert.equal(malformedDate.status, 400);
    const badActivity = await fetch(ctx.base, { method: 'POST', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, activity: [{ id: 'a', unexpected: true }] }) });
    assert.equal(badActivity.status, 400);
    const exactLimit = await fetch(ctx.base, { method: 'POST', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, notes: 'x'.repeat(10000) }) });
    assert.equal(exactLimit.status, 201);
    const overLimit = await fetch(ctx.base, { method: 'POST', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ ...validBody, notes: 'x'.repeat(10001) }) });
    assert.equal(overLimit.status, 400);
  } finally { await ctx.close(); }
});

test('PATCH replaces supplied nested arrays and preserves arrays that are omitted', async () => {
  const ctx = await startApp();
  try {
    const payload = { ...validBody, events: [{ id: 'e1', type: 'follow-up', date: '2026-12-21', title: 'Call' }], interviews: [{ id: 'i1', roundName: 'Screen', result: 'Pending' }], activity: [{ id: 'a1', type: 'note', label: 'Saved', details: '', at: '2026-12-17T00:00:00.000Z' }] };
    const created = await fetch(ctx.base, { method: 'POST', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    const { application } = await created.json();
    const patch = await fetch(`${ctx.base}/${application._id}`, { method: 'PATCH', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ notes: 'Only notes changed' }) });
    const afterOmitted = (await patch.json()).application;
    assert.deepEqual(afterOmitted.events, payload.events);
    assert.deepEqual(afterOmitted.interviews, payload.interviews);
    assert.deepEqual(afterOmitted.activity, payload.activity);
    const replacement = [{ id: 'e2', type: 'interview', date: '2026-12-22', title: 'Round 2' }];
    const arrayPatch = await fetch(`${ctx.base}/${application._id}`, { method: 'PATCH', headers: { authorization: 'Bearer valid-user-a', 'content-type': 'application/json' }, body: JSON.stringify({ events: replacement }) });
    const afterArray = (await arrayPatch.json()).application;
    assert.deepEqual(afterArray.events, replacement);
    assert.deepEqual(afterArray.interviews, payload.interviews);
    assert.deepEqual(afterArray.activity, payload.activity);
  } finally { await ctx.close(); }
});

test('database failures return sanitized errors', async () => {
  const ctx = await startApp({ database: memoryDatabase({ fail: true }) });
  try {
    const response = await fetch(ctx.base, { headers: { authorization: 'Bearer valid-user-a' } });
    assert.equal(response.status, 500);
    const body = await response.text();
    assert.match(body, /unexpected server error/i);
    assert.doesNotMatch(body, /database secret/);
  } finally { await ctx.close(); }
});

test('CRUD endpoints report authentication as unavailable when verifier is not configured', async () => {
  const app = createApp({ config: { nodeEnv: 'test', oidcIssuerUrl: '', oidcAudience: '' } });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1/applications');
    assert.equal(response.status, 503);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});
