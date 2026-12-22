import 'dotenv/config';

function parseBool(v, fallback = false) {
  if (v === undefined || v === null || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  databaseUrl: process.env.DATABASE_URL || '',
  databaseSsl: parseBool(process.env.DATABASE_SSL, false),
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : 1,
  cookieName: 'dc3d_sid',
  sessionDays: 30,
  autosaveMs: 30_000,
  reconnectGraceMs: 90_000,
  hostGraceMs: 12_000,
  maxRooms: 30,
  tickMs: 33,
  maxHttpBody: '64kb',
};

if (!config.databaseUrl) {
  console.error('\n[Datenbank] DATABASE_URL ist nicht gesetzt.');
  console.error('Bitte PostgreSQL verbinden und DATABASE_URL in der Umgebung (oder .env) eintragen.');
  console.error('Beispiel: DATABASE_URL=postgres://postgres:postgres@localhost:5432/disaster_company\n');
}
