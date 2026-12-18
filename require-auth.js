'use strict';

function requireAuth(req, res, next) {
  // The verifier puts validated JWT claims in req.auth.payload.
  const claims = req.auth && req.auth.payload;
  if (!claims || typeof claims.sub !== 'string' || !claims.sub.trim()) {
    return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });
  }

  req.userId = claims.sub;
  return next();
}

module.exports = { requireAuth };
