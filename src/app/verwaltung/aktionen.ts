'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  aendere, BuchungsFehler, loescheStornierte, markiereBezahlt, markiereOffen, storniere, trageEin, zeigeName, type Kundendaten,
} from '../../lib/buchung.ts';
import { anzahlFelder, euro, leseFelder, leseListe } from '../../lib/feld.ts';
import { pruefeKundendaten } from '../../lib/kundendaten.ts';
import { holeIpHash, imLimit, istAdmin, meldeAdminAb, meldeAdminAn } from '../../lib/schutz.ts';

export async function anmelden(daten: FormData) {
  if (!(await imLimit('anmeldung', await holeIpHash(), 8, 900))) redirect('/verwaltung?fehler=limit');
  const erfolg = await meldeAdminAn(String(daten.get('passwort') ?? ''));
  redirect(erfolg ? '/verwaltung' : '/verwaltung?fehler=passwort');
}

export async function abmelden() {
  await meldeAdminAb();
  redirect('/verwaltung');
}

const KENNUNG = /^[0-9a-f-]{36}$/;

const AKTIONEN = {
  bezahlt: markiereBezahlt,
  offen: markiereOffen,
  stornieren: storniere,
  loeschen: loescheStornierte,
  zeigen: (id: string) => zeigeName(id, true),
  verbergen: (id: string) => zeigeName(id, false),
};

export async function bearbeite(aktion: keyof typeof AKTIONEN, id: string) {
  if (!(await istAdmin())) redirect('/verwaltung');
  if (!Object.hasOwn(AKTIONEN, aktion) || !KENNUNG.test(id)) return;
  await AKTIONEN[aktion](id);
  revalidatePath('/verwaltung');
}

interface Antwort {
  ok: boolean;
  text: string;
}

export async function speichere(id: string, eingabe: Record<string, string>): Promise<Antwort> {
  if (!(await istAdmin())) redirect('/verwaltung');
  if (typeof id !== 'string' || !KENNUNG.test(id)) return { ok: false, text: 'Diese Patenschaft gibt es nicht.' };
  const felder = leseFelder(String(eingabe?.felder ?? ''));
  if (!felder) return { ok: false, text: 'Die Felder sind nicht verständlich. Beispiel: C4 bis C28, J15' };
  const { daten, fehler } = pruefeKundendaten(eingabe);
  // Vom Verein eingetragene Paten haben oft nur einen Namen, leere Angaben sind hier erlaubt
  for (const [name, text] of Object.entries(fehler)) {
    if (name === 'firma' || daten[name as keyof Kundendaten]) return { ok: false, text };
  }
  try {
    const { nachher, summeGeaendert } = await aendere(id, daten, felder);
    revalidatePath('/verwaltung');
    if (!summeGeaendert) return { ok: true, text: 'Gespeichert.' };
    const hinweis = nachher.status === 'bezahlt' ? ' Der Eintrag steht weiter auf bezahlt, bitte prüfen.' : '';
    return { ok: true, text: `Gespeichert. Neue Summe: ${euro(nachher.summe_cent)}.${hinweis}` };
  } catch (f) {
    if (f instanceof BuchungsFehler) return { ok: false, text: f.message };
    throw f;
  }
}

export async function trageListeEin(text: string, bezahlt: boolean, sichtbar: boolean): Promise<Antwort> {
  if (!(await istAdmin())) redirect('/verwaltung');
  if (typeof text !== 'string' || text.length > 20_000) return { ok: false, text: 'Die Liste ist zu lang.' };
  const liste = leseListe(text);
  if ('fehler' in liste) return { ok: false, text: `Diese Zeile ist nicht verständlich: ${liste.fehler}` };
  if (!liste.eintraege.length) return { ok: false, text: 'Die Liste ist leer.' };
  try {
    const anzahl = await trageEin(liste.eintraege, bezahlt === true, sichtbar === true);
    revalidatePath('/verwaltung');
    return { ok: true, text: `${anzahlFelder(anzahl)} eingetragen.` };
  } catch (fehler) {
    if (fehler instanceof BuchungsFehler) return { ok: false, text: fehler.message };
    throw fehler;
  }
}
