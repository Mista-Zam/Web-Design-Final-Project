import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config, PATHS, ROOT_DIR } from '../../config/index.js';

let db = null;
let activePath = null;
let transactionDepth = 0;
const commitCallbacks = [];

export { ROOT_DIR };

export function getDbPath() {
  return config.dbPath;
}

export function getDb() {
  if (db) return db;

  activePath = getDbPath();
  fs.mkdirSync(path.dirname(activePath), { recursive: true });

  db = new DatabaseSync(activePath);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');

  const schema = fs.readFileSync(PATHS.schema, 'utf8');
  db.exec(schema);
  return db;
}

/**
 * Run a synchronous function inside a BEGIN IMMEDIATE transaction.
 * If the function throws, every write in the transaction is rolled back.
 */
export function withTransaction(fn) {
  const conn = getDb();
  conn.exec('BEGIN IMMEDIATE');
  transactionDepth += 1;
  try {
    const result = fn(conn);
    if (result && typeof result.then === 'function') {
      throw new Error('withTransaction callbacks must be synchronous');
    }
    conn.exec('COMMIT');
    transactionDepth -= 1;

    const callbacks = commitCallbacks.splice(0, commitCallbacks.length);
    for (const callback of callbacks) {
      try {
        callback();
      } catch (error) {
        console.error('Post-commit callback failed:', error);
      }
    }
    return result;
  } catch (error) {
    transactionDepth = Math.max(0, transactionDepth - 1);
    commitCallbacks.length = 0;
    try {
      conn.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors so the original failure is preserved.
    }
    throw error;
  }
}

/**
 * Schedule work that should only run after the active transaction commits.
 * Outside a transaction the callback runs immediately.
 */
export function afterCommit(callback) {
  if (typeof callback !== 'function') return;
  if (transactionDepth > 0) {
    commitCallbacks.push(callback);
    return;
  }
  callback();
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
    activePath = null;
  }
}

export function getActiveDbPath() {
  return activePath;
}
