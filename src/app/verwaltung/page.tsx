import type { Metadata } from 'next';
import { Bestaetigen } from '../../components/Bestaetigen.tsx';
import { Bearbeiten } from '../../components/Bearbeiten.tsx';
import { Eintragen } from '../../components/Eintragen.tsx';
import { bestellnummer, ladeBestellungen } from '../../lib/buchung.ts';
import { datenbankProblem } from '../../lib/db.ts';
import { ANZAHL_FELDER, beschreibe, euro, umfang, zahl } from '../../lib/feld.ts';
import { adminEingerichtet, istAdmin } from '../../lib/schutz.ts';
import { abmelden, anmelden, bearbeite } from './aktionen.ts';

export const metadata: Metadata = { title: 'Verwaltung | Patenschaften', robots: { index: false } };
export const dynamic = 'force-dynamic';

const STATUS = { offen: 'Zahlung offen', bezahlt: 'Bezahlt', storniert: 'Storniert' };
const FEHLER: Record<string, string> = {
  passwort: 'Das Passwort stimmt nicht.',
  limit: 'Zu viele Versuche. Bitte warten Sie 15 Minuten.',
};

const datum = (d: Date) =>
  new Date(d).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' });

export default async function Verwaltung({ searchParams }: { searchParams: Promise<{ fehler?: string }> }) {
  const problem = await datenbankProblem();
  if (problem) {
    return (
      <main className="anmeldung">
        <h1>Verwaltung</h1>
        <p>{problem}</p>
      </main>
    );
  }
  if (!(await istAdmin())) {
    const meldung = FEHLER[(await searchParams).fehler ?? ''];
    return (
      <form action={anmelden} className="anmeldung">
        <h1>Verwaltung</h1>
        {adminEingerichtet() ? (
          <>
            <div className="eingabe">
              <label htmlFor="passwort">Passwort</label>
              <input id="passwort" name="passwort" type="password" autoComplete="current-password" required autoFocus />
            </div>
            {meldung && (
              <p className="meldung" role="alert">
                {meldung}
              </p>
            )}
            <button className="haupt">Anmelden</button>
          </>
        ) : (
          <p>Es ist noch kein Passwort eingerichtet. Bitte ADMIN_PASSWORT mit mindestens 12 Zeichen setzen.</p>
        )}
      </form>
    );
  }

  const bestellungen = await ladeBestellungen();
  const aktive = bestellungen.filter((b) => b.status !== 'storniert');
  const flaeche = aktive.reduce((s, b) => s + b.felder.length, 0);
  const summe = (status: string) => bestellungen.filter((b) => b.status === status).reduce((s, b) => s + b.summe_cent, 0);

  return (
    <main className="verwaltung">
      <div className="kopf">
        <h1>Patenschaften</h1>
        <a className="knopf" href="/verwaltung/export">
          Als CSV laden
        </a>
        <form action={abmelden}>
          <button>Abmelden</button>
        </form>
      </div>

      <dl className="kennzahlen">
        <div>
          <dt>Vergeben</dt>
          <dd>
            {zahl(flaeche)} von {zahl(ANZAHL_FELDER)} Feldern
          </dd>
        </div>
        <div>
          <dt>Bezahlt</dt>
          <dd>{euro(summe('bezahlt'))}</dd>
        </div>
        <div>
          <dt>Zahlung offen</dt>
          <dd>{euro(summe('offen'))}</dd>
        </div>
      </dl>

      <Eintragen />

      {!bestellungen.length && <p>Noch keine Patenschaften.</p>}
      {bestellungen.map((b) => (
        <article key={b.id} className={`bestellung ${b.status}`}>
          <div>
            <strong>{bestellnummer(b)}</strong>
            <br />
            {datum(b.erstellt)}
            <br />
            <span className={`status ${b.status === 'offen' ? 'offen-status' : ''}`}>{STATUS[b.status]}</span>
            <br />
            {umfang(b.felder.length)}, {euro(b.summe_cent)}
          </div>
          <div>
            <strong>{b.firma}</strong>
            {[b.ansprechpartner, b.strasse, `${b.plz} ${b.ort}`.trim(), b.email && <a href={`mailto:${b.email}`}>{b.email}</a>, b.telefon]
              .filter(Boolean)
              .map((angabe, i) => (
                <div key={i}>{angabe}</div>
              ))}
          </div>
          <div>
            Felder: {beschreibe(b.felder).join(', ')}
            <br />
            Name auf dem Platz: {b.anzeigename || 'keiner'}
            {b.anzeigename && b.status === 'offen' && ' (sichtbar, sobald bezahlt)'}
            {b.nachricht && (
              <>
                <br />
                Notiz: {b.nachricht}
              </>
            )}
          </div>
          <div className="aktionen">
            {b.status === 'offen' && (
              <form action={bearbeite.bind(null, 'bezahlt', b.id)}>
                <button>Als bezahlt markieren</button>
              </form>
            )}
            {b.status === 'bezahlt' && (
              <form action={bearbeite.bind(null, 'offen', b.id)}>
                <button>Zahlung zurücknehmen</button>
              </form>
            )}
            {b.status !== 'storniert' && (
              <form action={bearbeite.bind(null, b.anzeigename ? 'verbergen' : 'zeigen', b.id)}>
                {b.anzeigename ? (
                  <button>Name ausblenden</button>
                ) : (
                  <Bestaetigen frage={`${b.firma} öffentlich auf dem Platz zeigen? Dafür muss die Einwilligung vorliegen.`}>Name zeigen</Bestaetigen>
                )}
              </form>
            )}
            {b.status !== 'storniert' ? (
              <form action={bearbeite.bind(null, 'stornieren', b.id)}>
                <Bestaetigen frage={`Bestellung ${bestellnummer(b)} stornieren? Die Felder werden wieder frei.`}>Stornieren</Bestaetigen>
              </form>
            ) : (
              <form action={bearbeite.bind(null, 'loeschen', b.id)}>
                <Bestaetigen frage={`Bestellung ${bestellnummer(b)} endgültig löschen?`}>Daten löschen</Bestaetigen>
              </form>
            )}
          </div>
          {b.status !== 'storniert' && (
            <Bearbeiten
              id={b.id}
              felder={beschreibe(b.felder).join(', ')}
              daten={{
                firma: b.firma, ansprechpartner: b.ansprechpartner, strasse: b.strasse, plz: b.plz, ort: b.ort,
                email: b.email, telefon: b.telefon, anzeigename: b.anzeigename, nachricht: b.nachricht,
              }}
            />
          )}
        </article>
      ))}
    </main>
  );
}
