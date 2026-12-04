import type Database from 'better-sqlite3';
import { WorkspaceFault } from '../../domain/pages';

const preferences = "CREATE TABLE preferences(slot INTEGER PRIMARY KEY CHECK(slot=1),theme TEXT NOT NULL CHECK(theme IN ('light','dark'))) STRICT";

/** R03 catalogues have user_version zero and no editor preferences. */
export function migrateCatalog(db: Database.Database) {
  db.transaction(() => {
    const version = db.pragma('user_version', { simple: true });
    const existing = db.prepare("SELECT sql FROM sqlite_schema WHERE name='preferences'").pluck().get();
    if (version === 1 && existing === preferences) return;
    if (version !== 0 || (existing !== undefined && existing !== preferences)) throw new WorkspaceFault('CORRUPT');
    if (existing === undefined) db.exec(preferences);
    db.pragma('user_version = 1');
  }).immediate();
}
