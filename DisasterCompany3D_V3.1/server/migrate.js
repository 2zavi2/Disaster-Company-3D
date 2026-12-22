import { config } from './config.js';
import { createPool, explainDbError, runMigrations } from './db.js';

export async function migrate(databaseUrl = config.databaseUrl) {
  if (!databaseUrl) throw new Error('DATABASE_URL ist nicht gesetzt.');
  const pool = createPool({ databaseUrl, databaseSsl: config.databaseSsl });
  try {
    await runMigrations(pool);
  } finally {
    await pool.end();
  }
}

const isCli = process.argv[1] && process.argv[1].endsWith('migrate.js');
if (isCli) {
  migrate()
    .then(() => { console.log('[Datenbank] Alle Migrationen sind aktuell.'); process.exit(0); })
    .catch((err) => {
      console.error('[Datenbank] Migration fehlgeschlagen:', explainDbError(err), err.code || '');
      process.exit(1);
    });
}
