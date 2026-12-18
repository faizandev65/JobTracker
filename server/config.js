'use strict';

const DEFAULT_PORT = 3000;
const DEFAULT_DB_NAME = 'jobtracker';
const DEFAULT_MAX_POOL_SIZE = 10;

function parseBoolean(value, fallback, name) {
  if (value === undefined || value === '') return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`${name} must be "true" or "false".`);
}

function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || 'development';
  const port = Number(env.PORT || DEFAULT_PORT);
  const maxPoolSize = Number(env.MONGODB_MAX_POOL_SIZE || DEFAULT_MAX_POOL_SIZE);
  const mongoUri = (env.MONGODB_URI || '').trim();
  const databaseName = (env.MONGODB_DB_NAME || DEFAULT_DB_NAME).trim();
  const mongoTls = parseBoolean(env.MONGODB_TLS, true, 'MONGODB_TLS');
  const oidcIssuerUrl = (env.OIDC_ISSUER_URL || '').trim();
  const oidcClientId = (env.OIDC_CLIENT_ID || '').trim();
  const oidcAudience = (env.OIDC_AUDIENCE || '').trim();

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  if (!Number.isInteger(maxPoolSize) || maxPoolSize < 1 || maxPoolSize > 100) {
    throw new Error('MONGODB_MAX_POOL_SIZE must be an integer between 1 and 100.');
  }
  if (!databaseName) throw new Error('MONGODB_DB_NAME cannot be empty.');
  if (mongoUri && !/^mongodb(?:\+srv)?:\/\//i.test(mongoUri)) {
    throw new Error('MONGODB_URI must use mongodb:// or mongodb+srv://.');
  }
  if (nodeEnv === 'production' && !mongoTls) {
    throw new Error('MongoDB TLS cannot be disabled in production.');
  }
  if (Boolean(oidcIssuerUrl) !== Boolean(oidcAudience)) {
    throw new Error('OIDC_ISSUER_URL and OIDC_AUDIENCE must both be configured.');
  }
  if (oidcIssuerUrl) {
    let issuer;
    try { issuer = new URL(oidcIssuerUrl); } catch { throw new Error('OIDC_ISSUER_URL must be a valid HTTPS URL.'); }
    if (issuer.protocol !== 'https:' || issuer.username || issuer.password || issuer.search || issuer.hash) {
      throw new Error('OIDC_ISSUER_URL must be a valid HTTPS issuer URL.');
    }
  }

  return Object.freeze({ nodeEnv, port, mongoUri, databaseName, mongoTls, maxPoolSize, oidcIssuerUrl, oidcClientId, oidcAudience });
}

module.exports = { loadConfig };
