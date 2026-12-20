import { bestellnummer, ladeBestellungen } from '../../../lib/buchung.ts';
import { beschreibe } from '../../../lib/feld.ts';
import { istAdmin } from '../../../lib/schutz.ts';

export const dynamic = 'force-dynamic';

const zelle = (wert: unknown) => {
  let text = String(wert ?? '');
  // Verhindert, dass Excel fremde Eingaben als Formel ausführt
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
};
const tag = (d: Date | null) => (d ? new Date(d).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' }) : '');

export async function GET() {
  if (!(await istAdmin())) return new Response('Nicht angemeldet', { status: 401 });
  const zeilen = [
    ['Nummer', 'Datum', 'Status', 'Bezahlt am', 'Firma', 'Ansprechpartner', 'Straße', 'PLZ', 'Ort', 'E-Mail', 'Telefon',
      'Name auf dem Platz', 'Nachricht', 'Anzahl', 'Summe in Euro', 'Felder'],
    ...(await ladeBestellungen()).map((b) => [
      bestellnummer(b), tag(b.erstellt), b.status, tag(b.bezahlt_am), b.firma, b.ansprechpartner, b.strasse, b.plz, b.ort,
      b.email, b.telefon, b.anzeigename, b.nachricht, b.felder.length, (b.summe_cent / 100).toFixed(2).replace('.', ','),
      beschreibe(b.felder).join('; '),
    ]),
  ];
  return new Response(`\uFEFF${zeilen.map((z) => z.map(zelle).join(';')).join('\r\n')}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="bestellungen.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
