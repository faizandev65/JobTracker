'use strict';

const { MongoClient } = require('mongodb');

// A module-level connection promise is reused by requests handled in the same
// warm Node process/function instance. Never create a client per request.
let clientPromise;

async function getMongoDatabase(config) {
  if (!config || !config.mongoUri) {
    throw new Error('MongoDB is not configured. Set MONGODB_URI before using database routes.');
  }

  if (!clientPromise) {
    const client = new MongoClient(config.mongoUri, {
      tls: config.mongoTls,
      maxPoolSize: config.maxPoolSize,
      minPoolSize: 0,
      maxIdleTimeMS: 30000,
      waitQueueTimeoutMS: 5000,
      connectTimeoutMS: 10000,
      serverSelectionTimeoutMS: 5000
    });

    clientPromise = client.connect().catch((error) => {
      clientPromise = undefined;
      throw error;
    });
  }

  const client = await clientPromise;
  return client.db(config.databaseName);
}

async function closeMongoConnection() {
  if (!clientPromise) return;
  const pendingClient = clientPromise;
  clientPromise = undefined;
  try {
    const client = await pendingClient;
    await client.close();
  } catch {
    // A failed connection has no usable pool to close.
  }
}

module.exports = { getMongoDatabase, closeMongoConnection };
