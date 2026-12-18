'use strict';

const path = require('node:path');
const express = require('express');

/** Serves only the unchanged frontend entry and public asset folders locally. */
function attachFrontendRoutes(app, projectRoot = path.resolve(__dirname, '..')) {
  const preserveCurrentFrontendPolicy = (req, res, next) => {
    // The existing page still uses inline boot code and Tailwind's browser CDN.
    // Keep the API CSP from silently breaking this local-only static preview.
    res.removeHeader('Content-Security-Policy');
    next();
  };
  app.get('/', preserveCurrentFrontendPolicy, (req, res) => res.sendFile(path.join(projectRoot, 'index.html')));
  app.use('/css', preserveCurrentFrontendPolicy, express.static(path.join(projectRoot, 'css'), { dotfiles: 'deny', index: false }));
  app.use('/js', preserveCurrentFrontendPolicy, express.static(path.join(projectRoot, 'js'), { dotfiles: 'deny', index: false }));
  return app;
}

module.exports = { attachFrontendRoutes };
