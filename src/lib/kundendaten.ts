import type { Kundendaten } from './buchung.ts';

interface Regel {
  max: number;
  fehlt?: string;
}

const REGELN: Record<keyof Kundendaten, Regel> = {
  firma: { max: 120, fehlt: 'Bitte Firma oder Namen angeben.' },
  ansprechpartner: { max: 120, fehlt: 'Bitte Ansprechpartner angeben.' },
  strasse: { max: 120, fehlt: 'Bitte Straße und Hausnummer angeben.' },
  plz: { max: 10, fehlt: 'Bitte Postleitzahl angeben.' },
  ort: { max: 80, fehlt: 'Bitte Ort angeben.' },
  email: { max: 200, fehlt: 'Bitte E-Mail Adresse angeben.' },
  telefon: { max: 40 },
  anzeigename: { max: 60 },
  nachricht: { max: 1000 },
};

export type FeldFehler = Partial<Record<keyof Kundendaten, string>>;

export function pruefeKundendaten(eingabe: unknown): { daten: Kundendaten; fehler: FeldFehler } {
  const quelle = (eingabe && typeof eingabe === 'object' ? eingabe : {}) as Record<string, unknown>;
  const daten = {} as Kundendaten;
  const fehler: FeldFehler = {};
  for (const [name, regel] of Object.entries(REGELN) as [keyof Kundendaten, Regel][]) {
    const roh = typeof quelle[name] === 'string' ? (quelle[name] as string) : '';
    // Zeilenumbrüche sind nur in der Nachricht sinnvoll.
    const wert = (name === 'nachricht' ? roh : roh.replace(/\s+/g, ' ')).replaceAll('\0', '').trim();
    if (!wert && regel.fehlt) fehler[name] = regel.fehlt;
    else if (wert.length > regel.max) fehler[name] = `Höchstens ${regel.max} Zeichen.`;
    daten[name] = wert;
  }
  if (!fehler.email && !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/.test(daten.email)) {
    fehler.email = 'Diese E-Mail Adresse ist nicht vollständig.';
  }
  if (!fehler.plz && !/^[A-Za-z0-9 ]{4,10}$/.test(daten.plz)) fehler.plz = 'Bitte Postleitzahl prüfen.';
  return { daten, fehler };
}
