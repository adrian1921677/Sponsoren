import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { abfrage } from './db.ts';

const SITZUNG = 'sponsorenplatz';
const ADMIN = 'verwaltung';
const ADMIN_DAUER = 60 * 60 * 12;

const cookieOptionen = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
} as const;

// Ohne Passwort bekommt jeder Serverstart einen eigenen Zufallswert.
const schluessel = createHash('sha256')
  .update(`sponsorenplatz:${process.env.ADMIN_PASSWORT || randomBytes(32).toString('hex')}`)
  .digest();

const signiere = (text: string) => createHmac('sha256', schluessel).update(text).digest('base64url');

function gleich(a: string, b: string) {
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export async function leseSitzung() {
  const wert = (await cookies()).get(SITZUNG)?.value;
  return wert && /^[\w-]{32}$/.test(wert) ? wert : null;
}

export async function holeSitzung() {
  const vorhanden = await leseSitzung();
  if (vorhanden) return vorhanden;
  const neu = randomBytes(24).toString('base64url');
  (await cookies()).set(SITZUNG, neu, cookieOptionen);
  return neu;
}

export async function holeIpHash() {
  const h = await headers();
  const ip = h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? 'lokal';
  return signiere(`ip:${ip}`).slice(0, 24);
}

/** Liefert false, sobald im Zeitfenster mehr Aufrufe als erlaubt kamen. */
export async function imLimit(zweck: string, ipHash: string, max: number, sekunden: number) {
  const fenster = Math.floor(Date.now() / 1000 / sekunden) * sekunden;
  const [{ anzahl }] = await abfrage<{ anzahl: number }>(
    `insert into ratenlimit as r (schluessel, fenster) values ($1, $2)
     on conflict (schluessel, fenster) do update set anzahl = r.anzahl + 1
     returning anzahl`,
    [`${zweck}:${ipHash}`, fenster],
  );
  if (Math.random() < 0.02) {
    await abfrage(`delete from ratenlimit where fenster < $1`, [fenster - 86_400]);
    await abfrage(`delete from plaetze where bestellung_id is null and reserviert_bis < now() - interval '1 day'`);
  }
  return anzahl <= max;
}

export const adminEingerichtet = () => (process.env.ADMIN_PASSWORT ?? '').length >= 12;

export async function istAdmin() {
  if (!adminEingerichtet()) return false;
  const [ablauf, signatur] = ((await cookies()).get(ADMIN)?.value ?? '').split('.');
  return !!signatur && Number(ablauf) > Date.now() && gleich(signatur, signiere(`admin:${ablauf}`));
}

export async function meldeAdminAn(passwort: string) {
  if (!adminEingerichtet() || !gleich(passwort, process.env.ADMIN_PASSWORT!)) return false;
  const ablauf = String(Date.now() + ADMIN_DAUER * 1000);
  (await cookies()).set(ADMIN, `${ablauf}.${signiere(`admin:${ablauf}`)}`, { ...cookieOptionen, maxAge: ADMIN_DAUER });
  return true;
}

export async function meldeAdminAb() {
  (await cookies()).delete(ADMIN);
}
