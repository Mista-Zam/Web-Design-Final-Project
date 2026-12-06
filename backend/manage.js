import fs from 'node:fs';
import { getDb, getDbPath, closeDb } from './app/db/index.js';
import { resetAndSeed } from './app/db/seed.js';

const command = (process.argv[2] || 'seed').toLowerCase();
const dbPath = getDbPath();

function removeDatabaseFiles() {
  closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.rmSync(`${dbPath}${suffix}`, { force: true });
    } catch {
      // Best effort cleanup on Windows; the next open will still work.
    }
  }
}

function printStatus() {
  const db = getDb();
  const counts = {
    users: db.prepare('SELECT COUNT(*) AS count FROM users').get().count,
    vendors: db.prepare('SELECT COUNT(*) AS count FROM vendors').get().count,
    products: db.prepare('SELECT COUNT(*) AS count FROM products').get().count,
    orders: db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,
    reviews: db.prepare('SELECT COUNT(*) AS count FROM reviews').get().count,
  };
  console.log(`Database: ${dbPath}`);
  console.log(counts);
}

switch (command) {
  case 'seed': {
    removeDatabaseFiles();
    const result = resetAndSeed();
    console.log(`Seeded Viridian Exchange database at ${dbPath}`);
    console.log(result);
    break;
  }
  case 'reset': {
    removeDatabaseFiles();
    getDb();
    console.log(`Reset database schema at ${dbPath}`);
    break;
  }
  case 'status': {
    printStatus();
    break;
  }
  case 'help':
  case '--help':
  case '-h': {
    console.log('Usage: node backend/manage.js [seed|reset|status]');
    console.log('  seed    Recreate the database and load demo data (default).');
    console.log('  reset   Recreate an empty database schema.');
    console.log('  status  Print the active database path and row counts.');
    break;
  }
  default: {
    console.error(`Unknown command: ${command}`);
    console.error('Usage: node backend/manage.js [seed|reset|status]');
    process.exitCode = 1;
  }
}

closeDb();
