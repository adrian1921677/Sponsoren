import { BuchungsFehler, ladeAuswahl, setzeAuswahl } from '../../../lib/buchung.ts';
import { pruefeFelder } from '../../../lib/feld.ts';
import { holeIpHash, holeSitzung, imLimit, leseSitzung } from '../../../lib/schutz.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const sitzung = await leseSitzung();
  return Response.json(sitzung ? await ladeAuswahl(sitzung) : { felder: [], restSekunden: 0 });
}

export async function PUT(anfrage: Request) {
  const felder = pruefeFelder((await anfrage.json().catch(() => null))?.felder);
  if (!felder) return Response.json({ meldung: 'Diese Auswahl ist ungültig.' }, { status: 400 });

  const ipHash = await holeIpHash();
  if (!(await imLimit('auswahl', ipHash, 120, 60))) {
    return Response.json({ meldung: 'Zu viele Anfragen. Bitte warten Sie einen Moment.' }, { status: 429 });
  }
  try {
    return Response.json(await setzeAuswahl(await holeSitzung(), ipHash, felder));
  } catch (fehler) {
    if (fehler instanceof BuchungsFehler) return Response.json({ meldung: fehler.message }, { status: 409 });
    throw fehler;
  }
}
