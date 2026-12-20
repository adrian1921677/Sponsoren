import { BuchungsFehler, bestelle, bestellnummer } from '../../../lib/buchung.ts';
import { pruefeFelder } from '../../../lib/feld.ts';
import { pruefeKundendaten } from '../../../lib/kundendaten.ts';
import { sendeBestellmails } from '../../../lib/mail.ts';
import { holeIpHash, imLimit, leseSitzung } from '../../../lib/schutz.ts';

export const dynamic = 'force-dynamic';

export async function POST(anfrage: Request) {
  const inhalt = await anfrage.json().catch(() => null);
  const felder = pruefeFelder(inhalt?.felder);
  const sitzung = await leseSitzung();
  if (!felder || !sitzung) {
    return Response.json(
      { meldung: 'Ihre Auswahl ist abgelaufen. Bitte wählen Sie die Felder noch einmal aus.' },
      { status: 409 },
    );
  }
  const { daten, fehler } = pruefeKundendaten(inhalt.daten);
  if (Object.keys(fehler).length) {
    return Response.json({ meldung: 'Bitte prüfen Sie die markierten Angaben.', fehler }, { status: 422 });
  }
  if (!(await imLimit('bestellung', await holeIpHash(), 10, 3600))) {
    return Response.json(
      { meldung: 'Zu viele Bestellungen in kurzer Zeit. Bitte melden Sie sich direkt beim Verein.' },
      { status: 429 },
    );
  }
  try {
    const bestellung = await bestelle(sitzung, felder, inhalt.preisCent, daten);
    return Response.json({
      nummer: bestellnummer(bestellung),
      summeCent: bestellung.summe_cent,
      mailVerschickt: await sendeBestellmails(bestellung),
    });
  } catch (f) {
    if (f instanceof BuchungsFehler) return Response.json({ meldung: f.message }, { status: 409 });
    throw f;
  }
}
