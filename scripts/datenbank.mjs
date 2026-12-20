// Legt die Tabellen an. Läuft bei jedem Vercel Build automatisch.
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;

if (!url) {
  console.warn('DATABASE_URL fehlt. Tabellen wurden nicht angelegt, bitte Datenbank verbinden und neu deployen.');
  process.exit(0);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  console.log('Datenbank ist bereit.');
} finally {
  await client.end();
}
