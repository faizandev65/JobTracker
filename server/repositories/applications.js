'use strict';

const { ObjectId } = require('mongodb');
const { randomUUID } = require('node:crypto');

const COLLECTION_NAME = 'applications';
const APPLICATION_FIELDS = [
  'company', 'role', 'location', 'salary', 'link', 'status', 'dateApplied', 'notes',
  'events', 'recruiterName', 'recruiterEmail', 'recruiterPhone', 'recruiterLinkedIn',
  'companyWebsite', 'companyLocation', 'jobDescription', 'jobSource', 'expectedSalary',
  'offeredSalary', 'noticePeriod', 'interviews', 'activity'
];

function requireUserId(userId) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw new TypeError('A verified userId is required.');
  }
  return userId;
}

function toObjectId(id) {
  if (id instanceof ObjectId) return id;
  if (typeof id !== 'string' || !ObjectId.isValid(id)) return null;
  const objectId = new ObjectId(id);
  return objectId.toHexString() === id.toLowerCase() ? objectId : null;
}

function pickApplicationFields(input) {
  const fields = {};
  for (const field of APPLICATION_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(input, field)) fields[field] = input[field];
  }
  return fields;
}

function createApplicationsRepository(database) {
  if (!database || typeof database.collection !== 'function') {
    throw new TypeError('A MongoDB database handle is required.');
  }

  const collection = database.collection(COLLECTION_NAME);

  return Object.freeze({
    async ensureIndexes() {
      return collection.createIndex({ userId: 1, updatedAt: -1 }, { name: 'userId_1_updatedAt_-1' });
    },

    async listByUser(userId, { limit = 50, cursor } = {}) {
      const owner = requireUserId(userId);
      const filter = { userId: owner };
      if (cursor) {
        filter.$or = [
          { updatedAt: { $lt: cursor.updatedAt } },
          { updatedAt: cursor.updatedAt, _id: { $lt: cursor.id } }
        ];
      }
      return collection.find(filter).sort({ updatedAt: -1, _id: -1 }).limit(limit + 1).toArray();
    },

    async createForUser(userId, input) {
      const owner = requireUserId(userId);
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Application data must be an object.');
      const now = new Date();
      const document = {
        ...pickApplicationFields(input),
        _id: new ObjectId(),
        id: typeof input.id === 'string' && input.id.trim() ? input.id : randomUUID(),
        userId: owner,
        createdAt: now,
        updatedAt: now
      };
      await collection.insertOne(document);
      return document;
    },

    async findByIdForUser(userId, id) {
      const owner = requireUserId(userId);
      const objectId = toObjectId(id);
      if (!objectId) return null;
      return collection.findOne({ _id: objectId, userId: owner });
    },

    async updateByIdForUser(userId, id, input) {
      const owner = requireUserId(userId);
      const objectId = toObjectId(id);
      if (!objectId) return null;
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Application data must be an object.');
      const fields = pickApplicationFields(input);
      if (!Object.keys(fields).length) return this.findByIdForUser(owner, objectId);
      const result = await collection.findOneAndUpdate(
        { _id: objectId, userId: owner },
        { $set: { ...fields, updatedAt: new Date() } },
        { returnDocument: 'after' }
      );
      return result && (result.value || result);
    },

    async deleteByIdForUser(userId, id) {
      const owner = requireUserId(userId);
      const objectId = toObjectId(id);
      if (!objectId) return false;
      const result = await collection.deleteOne({ _id: objectId, userId: owner });
      return result.deletedCount === 1;
    }
  });
}

module.exports = { APPLICATION_FIELDS, COLLECTION_NAME, createApplicationsRepository };
