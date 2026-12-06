import { config } from '../config/index.js';
import { createApp } from './app.js';
import { closeDb } from './db/index.js';

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`\n  Viridian Exchange is running at http://localhost:${config.port}\n`);
});

function shutdown(signal) {
  console.log(`\n${signal} received. Closing server...`);
  server.close(() => {
    closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
