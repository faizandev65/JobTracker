'use strict';

/**
 * Fail-closed guard for future private API routes. Phase 2's OIDC verifier must
 * set req.auth from a validated provider token before this middleware is used.
 */
function requireAuth(req, res, next) {
  const subject = req.auth?.payload?.sub;
  if (typeof subject !== 'string' || !subject.trim()) {
    return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Authentication is required.' } });
  }

  req.userId = subject;
  return next();
}

module.exports = { requireAuth };
