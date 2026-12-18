'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');
const { APPLICATION_FIELDS, createApplicationsRepository } = require('../server/repositories/applications');

function makeMockCollection() {
  const calls = [];
  const collection = {
    calls,
    async createIndex(...args) { calls.push(['createIndex', ...args]); return 'userId_1_updatedAt_-1'; },
    find(filter) {
      calls.push(['find', filter]);
      return {
        sort(value) { calls.push(['sort', value]); return this; },
        limit(value) { calls.push(['limit', value]); return this; },
        async toArray() { return []; }
      };
    },
    async insertOne(document) { calls.push(['insertOne', document]); return { insertedId: document._id }; },
    async findOne(filter) { calls.push(['findOne', filter]); return null; },
    async findOneAndUpdate(filter, update, options) { calls.push(['findOneAndUpdate', filter, update, options]); return { value: null }; },
    async deleteOne(filter) { calls.push(['deleteOne', filter]); return { deletedCount: 1 }; }
  };
  return collection;
}

function makeDatabase(collection) {
  return { collection(name) { assert.equal(name, 'applications'); return collection; } };
}

test('repository creates the per-user updated-time index and scopes listing', async () => {
  const collection = makeMockCollection();
  const repository = createApplicationsRepository(makeDatabase(collection));
  await repository.ensureIndexes();
  await repository.listByUser('auth0|user-a', { limit: 20 });
  assert.deepEqual(collection.calls[0], ['createIndex', { userId: 1, updatedAt: -1 }, { name: 'userId_1_updatedAt_-1' }]);
  assert.deepEqual(collection.calls[1], ['find', { userId: 'auth0|user-a' }]);
  assert.deepEqual(collection.calls[2], ['sort', { updatedAt: -1, _id: -1 }]);
  assert.deepEqual(collection.calls[3], ['limit', 21]);
  assert.deepEqual(collection.calls[1][1].userId, 'auth0|user-a');
});

test('create retains the complete frontend shape and assigns ownership from verified userId', async () => {
  const collection = makeMockCollection();
  const repository = createApplicationsRepository(makeDatabase(collection));
  const application = Object.fromEntries(APPLICATION_FIELDS.map((field) => [field, field]));
  application.events = [{ id: 'event-1', type: 'interview', date: '2026-12-20' }];
  application.interviews = [{ id: 'interview-1', roundName: 'Technical' }];
  application.activity = [{ id: 'activity-1', type: 'created' }];
  const created = await repository.createForUser('auth0|verified-user', { ...application, id: 'client-id', userId: 'attacker|other-user', ignored: true });
  const inserted = collection.calls.find(([name]) => name === 'insertOne')[1];
  assert.deepEqual(Object.keys(created).filter((key) => APPLICATION_FIELDS.includes(key)).sort(), [...APPLICATION_FIELDS].sort());
  assert.equal(created.events, application.events);
  assert.equal(created.interviews, application.interviews);
  assert.equal(created.activity, application.activity);
  assert.equal(inserted.userId, 'auth0|verified-user');
  assert.equal(inserted.id, 'client-id');
  assert.equal(inserted.ignored, undefined);
  assert.ok(inserted._id instanceof ObjectId);
  assert.ok(inserted.createdAt instanceof Date);
  assert.ok(inserted.updatedAt instanceof Date);
});

test('read, update, and delete always scope filters by verified userId', async () => {
  const collection = makeMockCollection();
  const repository = createApplicationsRepository(makeDatabase(collection));
  const id = new ObjectId().toHexString();
  await repository.findByIdForUser('auth0|user-a', id);
  await repository.updateByIdForUser('auth0|user-a', id, { company: 'Updated', userId: 'attacker|user-b', createdAt: new Date() });
  await repository.deleteByIdForUser('auth0|user-a', id);
  assert.deepEqual(collection.calls[0], ['findOne', { _id: new ObjectId(id), userId: 'auth0|user-a' }]);
  assert.deepEqual(collection.calls[1][1], { _id: new ObjectId(id), userId: 'auth0|user-a' });
  assert.deepEqual(collection.calls[1][2].$set.company, 'Updated');
  assert.equal(collection.calls[1][2].$set.userId, undefined);
  assert.equal(collection.calls[1][2].$set.createdAt, undefined);
  assert.deepEqual(collection.calls[2], ['deleteOne', { _id: new ObjectId(id), userId: 'auth0|user-a' }]);
});

test('repository rejects missing user IDs and malformed input without database writes', async () => {
  const collection = makeMockCollection();
  const repository = createApplicationsRepository(makeDatabase(collection));
  await assert.rejects(repository.listByUser(' '), /verified userId/);
  await assert.rejects(repository.createForUser('', { company: 'Example' }), /verified userId/);
  await assert.rejects(repository.createForUser('auth0|user-a', null), /must be an object/);
  assert.equal(await repository.findByIdForUser('auth0|user-a', 'bad-id'), null);
  assert.equal(await repository.deleteByIdForUser('auth0|user-a', 'bad-id'), false);
  assert.equal(collection.calls.some(([name]) => ['insertOne', 'findOne', 'findOneAndUpdate', 'deleteOne'].includes(name)), false);
});
