import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

type Zeile = Record<string, any>;
export type Abfrage = <T extends Zeile = Zeile>(sql: string, werte?: unknown[]) => Promise<T[]>;

interface Datenbank {
  abfrage: Abfrage;
  transaktion: <T>(fn: (q: Abfrage) => Promise<T>) => Promise<T>;
}

async function verbindePostgres(url: string): Promise<Datenbank> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
  pool.on('error', (fehler) => console.error('Datenbankverbindung verloren', fehler));
  return {
    abfrage: async (sql, werte) => (await pool.query(sql, werte)).rows,
    transaktion: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const ergebnis = await fn(async (sql, werte) => (await client.query(sql, werte)).rows);
        await client.query('commit');
        return ergebnis;
      } catch (fehler) {
        await client.query('rollback').catch(() => {});
        throw fehler;
      } finally {
        client.release();
      }
    },
  };
}

async function verbindeLokal(): Promise<Datenbank> {
  const { PGlite } = await import('@electric-sql/pglite');
  const ort = process.env.LOKALE_DB ?? path.join(process.cwd(), '.lokale-db');
  if (!ort.startsWith('memory:')) await mkdir(ort, { recursive: true });
  const lite = new PGlite(ort);
  await lite.exec(await readFile(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8'));
  return {
    abfrage: async (sql, werte) => (await lite.query(sql, werte)).rows as any,
    transaktion: (fn) =>
      lite.transaction((tx) => fn(async (sql, werte) => (await tx.query(sql, werte)).rows as any)) as any,
  };
}

const speicher = globalThis as unknown as { sponsorenDb?: Promise<Datenbank> };

function datenbank(): Promise<Datenbank> {
  if (!speicher.sponsorenDb) {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!url && process.env.VERCEL) throw new Error('DATABASE_URL fehlt. Bitte in Vercel eine Datenbank verbinden.');
    speicher.sponsorenDb = (url ? verbindePostgres(url) : verbindeLokal()).catch((fehler) => {
      speicher.sponsorenDb = undefined;
      throw fehler;
    });
  }
  return speicher.sponsorenDb;
}

export const abfrage: Abfrage = async (sql, werte) => (await datenbank()).abfrage(sql, werte);
export const transaktion = async <T>(fn: (q: Abfrage) => Promise<T>) => (await datenbank()).transaktion(fn);
