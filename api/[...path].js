'use strict';

// Vercel catch-all API function. Static frontend files remain at their current
// project paths; this function only forwards /api/* requests to Express.
const { createApp } = require('../server/app');

module.exports = createApp();
