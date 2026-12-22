// Startet eine lokale Test-PostgreSQL-Instanz (nur für Entwicklung/Tests).
// Verwendung: node scripts/dev-db.mjs [port] [datenbankname]
import EmbeddedPostgres from 'embedded-postgres';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const port = Number(process.argv[2] || 55432);
const dbName = process.argv[3] || 'disaster_company';
const dir = path.resolve('.test-data', `pg-${port}`);
mkdirSync(dir, { recursive: true });

const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: 'postgres',
  password: 'postgres',
  port,
  persistent: true,
  autoRehydrateSymlinks: true,
  onLog: () => {},
  onError: (e) => console.error('[pg]', typeof e === 'string' ? e : e?.message || e),
});

await pg.initialise();
await pg.start();
try { await pg.createDatabase(dbName); } catch { /* existiert bereits */ }
console.log(`PG_READY postgres://postgres:postgres@127.0.0.1:${port}/${dbName}`);

const shutdown = async () => { try { await pg.stop(); } catch { /* egal */ } process.exit(0); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
setInterval(() => {}, 1 << 30);
