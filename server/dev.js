'use strict';

require('dotenv').config();

const { createApp } = require('./app');
const { loadConfig } = require('./config');
const { closeMongoConnection } = require('./database');
const { attachFrontendRoutes } = require('./frontend');

const config = loadConfig();
const app = createApp({ config });
// Local development serves only the existing frontend entry and its assets;
// it does not expose the project root or any environment/config files.
attachFrontendRoutes(app);

const server = app.listen(config.port, () => {
  console.log(`JobTracker local server listening on port ${config.port}`);
});

async function shutdown() {
  server.close(async () => {
    await closeMongoConnection();
    process.exit(0);
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
