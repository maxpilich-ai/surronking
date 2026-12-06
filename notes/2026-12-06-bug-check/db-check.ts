// Read-only look at a site copy's database: schema version, tables, row
// counts and SQLite's own integrity check. Opens the file read-only, so it
// is safe while the server runs. Use it on the STAGE copy (owner rule 2).
// Usage: node db-check.ts <path to surronking.db>
import { DatabaseSync } from 'node:sqlite';
const file = process.argv[2];
if (!file) throw new Error('give the path to the .db file');
const db = new DatabaseSync(file, { readOnly: true });
const one = (sql: string) => db.prepare(sql).get() as Record<string, unknown>;
console.log('user_version (schema):', one('PRAGMA user_version').user_version);
console.log('journal mode:', one('PRAGMA journal_mode').journal_mode);
console.log('integrity check:', one('PRAGMA integrity_check').integrity_check);
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[];
for (const t of tables) console.log(`table ${t.name}: ${one(`SELECT COUNT(*) AS n FROM "${t.name.replace(/"/g, '""')}"`).n} rows`);
db.close();
