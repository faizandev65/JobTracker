'use strict';

const { auth } = require('express-oauth2-jwt-bearer');

function createVerifyAuth0Token(config) {
  if (!config || !config.oidcIssuerUrl || !config.oidcAudience) return null;

  return auth({
    issuerBaseURL: config.oidcIssuerUrl,
    audience: config.oidcAudience,
    tokenSigningAlg: 'RS256'
  });
}

module.exports = { createVerifyAuth0Token };
