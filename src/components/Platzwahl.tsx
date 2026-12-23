'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ANZAHL_FELDER, anzahlFelder, beschreibe, euro, schlageVor, umfang } from '../lib/feld.ts';
import { ENTWICKLER, FELD_QM, JAHR, KONTO, MAX_FELDER, PLATZ, PREIS_CENT, PREIS_HINWEIS, VEREIN } from '../verein.ts';
import type { Pinsel } from '../szene/szene.ts';
import { Bestellformular, type Ergebnis } from './Bestellformular.tsx';
import { Spielfeld, type SpielfeldGriff } from './Spielfeld.tsx';
import { useAuswahl } from './useAuswahl.ts';

const PINSEL: { name: string; pinsel: Pinsel }[] = [
  { name: '1 Feld', pinsel: [1, 1] },
  { name: '5 Felder', pinsel: [1, 5] },
  { name: 'Ganze Spalte', pinsel: [1, PLATZ.reihen] },
];
/** So viele Zeilen zeigt die Zusammenfassung höchstens. */
const ZEILEN = 4;

function Restzeit({ ablauf }: { ablauf: number }) {
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    setJetzt(Date.now());
    const t = setInterval(() => setJetzt(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ablauf]);
  const rest = Math.max(0, Math.round((ablauf - jetzt) / 1000));
  return (
    <p className="restzeit">
      Für Sie reserviert, noch{' '}
      <strong>
        {Math.floor(rest / 60)}:{String(rest % 60).padStart(2, '0')}
      </strong>{' '}
      Minuten
    </p>
  );
}

export function Platzwahl() {
  const [schritt, setSchritt] = useState<'wahl' | 'daten' | 'fertig'>('wahl');
  const [pinsel, setPinsel] = useState(PINSEL[0].pinsel);
  const [menge, setMenge] = useState('5');
  const [ergebnis, setErgebnis] = useState<Ergebnis | null>(null);
  const spielfeld = useRef<SpielfeldGriff>(null);
  const leiste = useRef<HTMLElement>(null);
  const a = useAuswahl(schritt !== 'fertig');

  const felder = [...a.auswahl];
  const frei = ANZAHL_FELDER - a.belegt.size - a.auswahl.size;
  const zeilen = beschreibe(felder);
  const gezeigt = zeilen.length > ZEILEN ? ZEILEN - 1 : ZEILEN;

  function wechsle(neu: typeof schritt) {
    setSchritt(neu);
    leiste.current?.scrollTo(0, 0);
    if (matchMedia('(max-width: 860px)').matches) leiste.current?.scrollIntoView({ block: 'start' });
  }

  // Läuft die Zeit während der Eingabe ab, geht es zurück zur Auswahl
  useEffect(() => {
    if (schritt === 'daten' && !a.auswahl.size) setSchritt('wahl');
  }, [schritt, a.auswahl]);

  function weiter() {
    spielfeld.current?.zeigeFelder(felder);
    wechsle('daten');
  }

  function vorschlagen(e: FormEvent) {
    e.preventDefault();
    const n = Number(menge);
    if (!Number.isInteger(n) || n < 1 || n > MAX_FELDER) {
      a.setMeldung(`Bitte geben Sie eine ganze Zahl von 1 bis ${MAX_FELDER} ein.`);
      return;
    }
    const vorschlag = schlageVor(n, a.belegt);
    if (vorschlag.length < n) {
      a.setMeldung(`Es sind nur noch ${anzahlFelder(vorschlag.length)} frei.`);
      return;
    }
    a.setze(vorschlag);
    spielfeld.current?.zeigeFelder(vorschlag);
  }

  return (
    <div className="seite">
      <Spielfeld
        ref={spielfeld}
        belegt={a.belegt}
        auswahl={a.auswahl}
        namen={a.namen}
        geladen={a.geladen}
        pinsel={pinsel}
        gesperrt={schritt !== 'wahl'}
        onWahl={a.schalte}
      />

      <main className="leiste" ref={leiste}>
        <p className="verein">
          <img src="/logo.webp" alt="" width={53} height={56} />
          <span>
            {VEREIN.name}
            <br />
            Kunstrasenplatz Patenschaften {JAHR}
          </span>
        </p>

        {schritt === 'wahl' && (
          <>
            <h1>Ihr Feld auf unserem neuen Kunstrasen</h1>
            <p className="einleitung">
              Wählen Sie Ihre Felder direkt auf dem Platz aus. Ein Feld hat {FELD_QM}&nbsp;m² und kostet{' '}
              {euro(PREIS_CENT)}.
            </p>

            <fieldset className="flaechen">
              <legend>Auswahl je Klick</legend>
              {PINSEL.map(({ name, pinsel: p }) => (
                <label key={name}>
                  <input type="radio" name="flaeche" checked={pinsel === p} onChange={() => setPinsel(p)} />
                  <span>{name}</span>
                </label>
              ))}
            </fieldset>

            <form className="vorschlag" onSubmit={vorschlagen} noValidate>
              <label htmlFor="menge">Oder freie Felder vorschlagen lassen</label>
              <div>
                <input
                  id="menge"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_FELDER}
                  value={menge}
                  onChange={(e) => setMenge(e.target.value)}
                />
                <span aria-hidden="true">Felder</span>
                <button type="submit" className="neben" disabled={!a.geladen}>
                  Vorschlagen
                </button>
              </div>
            </form>

            <div className="warenkorb">
              <h2>Ihre Auswahl</h2>
              {felder.length ? (
                <>
                  <dl className="summe">
                    <div>
                      <dt>{umfang(felder.length)}</dt>
                      <dd>{euro(felder.length * PREIS_CENT)}</dd>
                    </div>
                  </dl>
                  {PREIS_HINWEIS && <p className="hinweis">{PREIS_HINWEIS}</p>}
                  <ul className="plaetze">
                    {zeilen.slice(0, gezeigt).map((zeile) => (
                      <li key={zeile}>{zeile}</li>
                    ))}
                    {zeilen.length > gezeigt && <li>und {zeilen.length - gezeigt} weitere Bereiche</li>}
                  </ul>
                  {a.ablauf > 0 && <Restzeit ablauf={a.ablauf} />}
                </>
              ) : (
                <p className="hinweis">
                  Noch nichts ausgewählt.{a.geladen && ` Von ${ANZAHL_FELDER} Feldern sind ${frei} frei.`}
                </p>
              )}
              <p className="meldung" role="alert">
                {a.meldung}
              </p>
              {/* Auf dem Handy direkt unter dem Spielfeld erreichbar */}
              {(felder.length > 0 || a.meldung) && (
                <div className="schnellleiste">
                  {a.meldung && <p aria-hidden="true">{a.meldung}</p>}
                  {felder.length > 0 && (
                    <div>
                      <span>
                        {anzahlFelder(felder.length)}, <strong>{euro(felder.length * PREIS_CENT)}</strong>
                      </span>
                      <button type="button" className="haupt" disabled={!a.gesichert} onClick={weiter}>
                        Weiter
                      </button>
                    </div>
                  )}
                </div>
              )}
              {felder.length > 0 && (
                <>
                  <button type="button" className="haupt" disabled={!a.gesichert} onClick={weiter}>
                    Weiter
                  </button>
                  <button type="button" className="neben" onClick={() => a.setze([])}>
                    Auswahl löschen
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {schritt === 'daten' && (
          <>
            {a.ablauf > 0 && <Restzeit ablauf={a.ablauf} />}
            <Bestellformular
              felder={felder}
              onZurueck={() => wechsle('wahl')}
              onFertig={(e) => {
                setErgebnis(e);
                wechsle('fertig');
              }}
            />
          </>
        )}

        {schritt === 'fertig' && ergebnis && (
          <div role="status">
            <h1>Vielen Dank für Ihre Patenschaft</h1>
            <p className="einleitung">
              Ihre Bestellung ist beim Verein eingegangen, die Felder sind fest für Sie vergeben. Bitte überweisen Sie den
              Betrag auf dieses Konto.
            </p>
            <dl className="summe ueberweisung">
              <div>
                <dt>Empfänger</dt>
                <dd>{KONTO.empfaenger}</dd>
              </div>
              <div>
                <dt>IBAN</dt>
                <dd>{KONTO.iban}</dd>
              </div>
              <div>
                <dt>Betrag</dt>
                <dd>{euro(ergebnis.summeCent)}</dd>
              </div>
              <div>
                <dt>Verwendungszweck</dt>
                <dd>{ergebnis.name}</dd>
              </div>
            </dl>
            <p className="hinweis">
              Bestellnummer {ergebnis.nummer}, {umfang(ergebnis.anzahl)}
            </p>
            <p className="hinweis">
              {ergebnis.mailVerschickt
                ? 'Diese Angaben haben wir Ihnen auch per E-Mail geschickt.'
                : 'Bitte notieren Sie sich diese Angaben, bevor Sie die Seite schließen.'}
            </p>
            <button
              type="button"
              className="neben"
              onClick={() => {
                a.abschliessen();
                setErgebnis(null);
                wechsle('wahl');
                spielfeld.current?.zeigeUebersicht();
              }}
            >
              Weitere Felder auswählen
            </button>
          </div>
        )}

        <footer>
          <a href={VEREIN.impressum} target="_blank">
            Impressum
          </a>
          <a href={VEREIN.datenschutz} target="_blank">
            Datenschutz
          </a>
          <a href={VEREIN.website}>Zur Vereinsseite</a>
          <a href="/verwaltung" rel="nofollow">
            Verwaltung
          </a>
          <address className="entwickler">
            Entwickelt von {ENTWICKLER.name}
            <a href={`mailto:${ENTWICKLER.email}`}>{ENTWICKLER.email}</a>
            {ENTWICKLER.telefon && <a href={`tel:${ENTWICKLER.telefon.replace(/[^+\d]/g, '')}`}>{ENTWICKLER.telefon}</a>}
          </address>
        </footer>
      </main>
    </div>
  );
}
