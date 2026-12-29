import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// A number for this set of records. When it changes, phones drop visits half-filled against the old set.
export const newRun = (db) => db.exec(`PRAGMA user_version = ${1 + Math.floor(Math.random() * 2e9)}`);
export const run = (db) => db.prepare('PRAGMA user_version').get().user_version;

export function open(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY, bdm TEXT NOT NULL, outlet TEXT NOT NULL, day TEXT NOT NULL,
      started_at TEXT, finished_at TEXT, minutes REAL, clock TEXT,
      outcome TEXT, answers TEXT, distance INTEGER, accuracy INTEGER,
      phone TEXT, twin_answer TEXT, token TEXT UNIQUE,
      owner_reply TEXT, owner_note TEXT, owner_device TEXT, owner_at TEXT
    );
    CREATE TABLE IF NOT EXISTS promises (
      id INTEGER PRIMARY KEY, visit TEXT NOT NULL, outlet TEXT NOT NULL, bdm TEXT NOT NULL,
      side TEXT NOT NULL, what TEXT NOT NULL, due TEXT NOT NULL, kept TEXT, closed_by TEXT
    );
    CREATE TABLE IF NOT EXISTS skips (
      bdm TEXT, day TEXT, outlet TEXT, reason TEXT, PRIMARY KEY (bdm, day, outlet)
    );
    CREATE TABLE IF NOT EXISTS demo (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL);`);
  if (!run(db)) newRun(db);
  return db;
}
