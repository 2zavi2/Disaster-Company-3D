import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { Pool } = pg;
const migrationsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

/** Übersetzt technische PostgreSQL-Fehler in verständliche deutsche Meldungen. */
export function explainDbError(err) {
  const code = err?.code || '';
  if (code === 'ECONNREFUSED') return 'Die PostgreSQL-Datenbank ist nicht erreichbar (Verbindung abgelehnt).';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'Der Datenbank-Host konnte nicht gefunden werden. Prüfe DATABASE_URL.';
  if (code === '28P01' || code === '28000') return 'Die Datenbank hat Benutzername oder Passwort abgelehnt. Prüfe DATABASE_URL.';
  if (code === '3D000') return 'Die angegebene Datenbank existiert nicht. Bitte Datenbank anlegen oder DATABASE_URL prüfen.';
  if (code === '42P01') return 'Eine Datenbanktabelle fehlt. Bitte Migrationen ausführen (npm run migrate).';
  if (code === '42501') return 'Der Datenbankbenutzer hat keine ausreichenden Rechte.';
  if (code === '53300' || code === '57P03') return 'Die Datenbank ist gerade ausgelastet oder startet noch. Bitte kurz warten.';
  if (code === 'ETIMEDOUT' || code === '57P01') return 'Die Verbindung zur Datenbank wurde unterbrochen oder hat zu lange gedauert.';
  if (/timeout/i.test(err?.message || '')) return 'Zeitüberschreitung bei der Verbindung zur Datenbank.';
  if (/SSL|sslmode/i.test(err?.message || '')) return 'TLS/SSL-Verbindung zur Datenbank fehlgeschlagen. Prüfe DATABASE_SSL.';
  return 'Die Datenbankanfrage ist fehlgeschlagen. Bitte später erneut versuchen.';
}

export function isDbUnavailable(err) {
  const code = err?.code || '';
  return ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', '57P01', '57P03', '53300', '08006', '08001', '08003', '08004', '3D000', '42P01', '28P01', '28000'].includes(code)
    || /Connection terminated|timeout|ECONNRESET/i.test(err?.message || '');
}

export function createPool({ databaseUrl, databaseSsl }) {
  const useSsl = databaseSsl || /sslmode=require/i.test(databaseUrl || '');
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
    max: Number(process.env.PG_POOL_MAX) || 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    application_name: 'disaster-company-3d',
  });
  pool.on('error', (err) => {
    // Idle-Verbindungsfehler dürfen den Prozess nicht beenden.
    console.error('[Datenbank] Poolfehler:', err.code || '', err.message);
  });
  return pool;
}

export async function runMigrations(pool) {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    const files = (await readdir(migrationsDir)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      const already = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [file]);
      if (already.rowCount > 0) continue;
      const sql = await readFile(path.join(migrationsDir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations(version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`[Datenbank] Migration angewendet: ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    client.release();
  }
}

export async function waitForDatabase(pool, { attempts = 8, delayMs = 2000 } = {}) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      lastErr = err;
      console.error(`[Datenbank] Verbindungsversuch ${i}/${attempts} fehlgeschlagen: ${explainDbError(err)}`);
      if (i < attempts) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

/** Führt eine Transaktion aus und gibt die Verbindung immer zurück. */
export async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignorieren */ }
    throw err;
  } finally {
    client.release();
  }
}
