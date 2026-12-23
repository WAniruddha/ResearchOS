import type Database from 'better-sqlite3';
import { WorkspaceFault } from '../../domain/pages';
import { appZoomLimits } from '../../domain/workspace';

const themeColumns = "slot INTEGER PRIMARY KEY CHECK(slot=1),theme TEXT NOT NULL CHECK(theme IN ('light','dark'))";
const legacy = `CREATE TABLE preferences(${themeColumns}) STRICT`;
const zoomColumn = `zoom INTEGER NOT NULL DEFAULT 100 CHECK(zoom BETWEEN ${appZoomLimits.min} AND ${appZoomLimits.max} AND zoom % ${appZoomLimits.step} = 0)`;
const current = `CREATE TABLE preferences(${themeColumns}, ${zoomColumn}) STRICT`;

/** R03 catalogues have user_version zero and no editor preferences. */
export function migrateCatalog(db: Database.Database) {
  db.transaction(() => {
    const version = db.pragma('user_version', { simple: true });
    const existing = db.prepare("SELECT sql FROM sqlite_schema WHERE name='preferences'").pluck().get();
    if (version === 2 && existing === current) return;
    if (version !== 0 && version !== 1) throw new WorkspaceFault('CORRUPT');
    if (existing === legacy) db.exec('ALTER TABLE preferences ADD COLUMN ' + zoomColumn);
    else if (version === 0 && existing === undefined) db.exec(current);
    else if (version !== 0 || existing !== current) throw new WorkspaceFault('CORRUPT');
    db.pragma('user_version = 2');
  }).immediate();
}
