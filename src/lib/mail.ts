import { JAHR, KONTO, PREIS_HINWEIS, VEREIN } from '../verein.ts';
import { bestellnummer, type Bestellung } from './buchung.ts';
import { anzahlFelder, beschreibe, euro, umfang } from './feld.ts';

async function sende(an: string, betreff: string, text: string, antwortAn?: string) {
  const antwort = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_VON, to: an, subject: betreff, text, reply_to: antwortAn || undefined }),
    signal: AbortSignal.timeout(8000),
  });
  if (!antwort.ok) throw new Error(`Resend ${antwort.status}: ${await antwort.text()}`);
}

/** Verschickt Bestätigung und Vereinsmail. Liefert, ob die Bestätigung rausging. */
export async function sendeBestellmails(b: Bestellung): Promise<boolean> {
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_VON) return false;
  const nummer = bestellnummer(b);
  const verein = process.env.MAIL_AN || VEREIN.email;
  const details = [
    `Bestellnummer: ${nummer}`,
    `Patenschaft ${JAHR}: ${umfang(b.felder.length)}`,
    `Summe: ${euro(b.summe_cent)} ${PREIS_HINWEIS}`.trim(),
    '',
    ...beschreibe(b.felder),
    '',
    b.firma,
    b.ansprechpartner,
    b.strasse,
    `${b.plz} ${b.ort}`,
    b.email,
    b.telefon,
  ];
  const kundenText = [
    `Guten Tag ${b.ansprechpartner},`,
    '',
    'vielen Dank für Ihre Unterstützung. Wir haben Ihre Bestellung erhalten. Bitte überweisen Sie den Betrag auf dieses Konto:',
    '',
    `Empfänger: ${KONTO.empfaenger}`,
    `IBAN: ${KONTO.iban}`,
    `Betrag: ${euro(b.summe_cent)}`,
    `Verwendungszweck: ${b.firma}`,
    '',
    ...details,
    '',
    VEREIN.name,
  ].join('\n');
  const vereinsText = [
    ...details,
    '',
    `Name auf dem Platz: ${b.anzeigename || 'keiner'}`,
    `Nachricht: ${b.nachricht || 'keine'}`,
  ].join('\n');

  const [kunde, intern] = await Promise.allSettled([
    sende(b.email, `Ihre Bestellung ${nummer} beim ${VEREIN.kurz}`, kundenText, verein),
    verein && sende(verein, `Neue Bestellung ${nummer}: ${anzahlFelder(b.felder.length)}, ${b.firma}`, vereinsText, b.email),
  ]);
  for (const ergebnis of [kunde, intern]) {
    if (ergebnis.status === 'rejected') console.error('Mail nicht verschickt', nummer, ergebnis.reason);
  }
  return kunde.status === 'fulfilled';
}
