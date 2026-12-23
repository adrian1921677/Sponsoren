'use client';

import { useRef, useState, type FormEvent } from 'react';
import type { Kundendaten } from '../lib/buchung.ts';
import { anzahlFelder, euro } from '../lib/feld.ts';
import type { FeldFehler } from '../lib/kundendaten.ts';
import { PREIS_CENT, PREIS_HINWEIS, VEREIN } from '../verein.ts';

export interface Ergebnis {
  nummer: string;
  summeCent: number;
  mailVerschickt: boolean;
  name: string;
  anzahl: number;
}

interface Props {
  felder: number[];
  onZurueck: () => void;
  onFertig: (ergebnis: Ergebnis) => void;
}

export function Bestellformular({ felder, onZurueck, onFertig }: Props) {
  const formular = useRef<HTMLFormElement>(null);
  const [fehler, setFehler] = useState<FeldFehler>({});
  const [meldung, setMeldung] = useState('');
  const [sendet, setSendet] = useState(false);

  async function absenden(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sendet) return;
    const daten = Object.fromEntries(new FormData(e.currentTarget)) as unknown as Kundendaten;
    setSendet(true);
    setMeldung('');
    setFehler({});
    const antwort = await fetch('/api/bestellung', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ felder, preisCent: PREIS_CENT, daten }),
    }).catch(() => null);
    const inhalt = await antwort?.json().catch(() => null);
    setSendet(false);
    if (antwort?.ok && inhalt) return onFertig({ ...inhalt, name: daten.firma.trim(), anzahl: felder.length });

    setMeldung(inhalt?.meldung ?? 'Die Bestellung konnte nicht gesendet werden. Bitte versuchen Sie es noch einmal.');
    if (inhalt?.fehler) {
      setFehler(inhalt.fehler);
      (formular.current?.elements.namedItem(Object.keys(inhalt.fehler)[0]) as HTMLElement | null)?.focus();
    }
  }

  const eingabe = (name: keyof Kundendaten, label: string, attribute: React.ComponentProps<'input'> = {}) => (
    <div className="eingabe">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        maxLength={120}
        aria-invalid={!!fehler[name]}
        aria-describedby={fehler[name] ? `${name}Fehler` : undefined}
        {...attribute}
      />
      {fehler[name] && (
        <p id={`${name}Fehler`} className="fehler">
          {fehler[name]}
        </p>
      )}
    </div>
  );

  return (
    <form ref={formular} onSubmit={absenden} noValidate className="formular">
      <h2>Ihre Daten</h2>
      {eingabe('firma', 'Firma oder Name', { autoComplete: 'organization', required: true })}
      {eingabe('ansprechpartner', 'Ansprechpartner', { autoComplete: 'name', required: true })}
      {eingabe('strasse', 'Straße und Hausnummer', { autoComplete: 'street-address', required: true })}
      <div className="nebeneinander">
        {eingabe('plz', 'PLZ', { autoComplete: 'postal-code', inputMode: 'numeric', maxLength: 10, required: true })}
        {eingabe('ort', 'Ort', { autoComplete: 'address-level2', maxLength: 80, required: true })}
      </div>
      {eingabe('email', 'E-Mail', { type: 'email', autoComplete: 'email', maxLength: 200, required: true })}
      {eingabe('telefon', 'Telefon (freiwillig)', { type: 'tel', autoComplete: 'tel', maxLength: 40 })}
      {eingabe('anzeigename', 'Name auf dem Platz (freiwillig)', { maxLength: 60, autoComplete: 'off' })}
      <p className="hinweis">
        Dieser Name ist nach Zahlungseingang für alle Besucher auf Ihren Feldern sichtbar. Ohne Angabe bleibt Ihre Patenschaft anonym.
        Möchten Sie den Namen später entfernen lassen, genügt eine kurze Nachricht an {VEREIN.email}.
      </p>
      <div className="eingabe">
        <label htmlFor="nachricht">Nachricht an den Verein (freiwillig)</label>
        <textarea id="nachricht" name="nachricht" rows={3} maxLength={1000} />
      </div>

      <dl className="summe">
        <div>
          <dt>
            {anzahlFelder(felder.length)} zu je {euro(PREIS_CENT)}
          </dt>
          <dd>{euro(felder.length * PREIS_CENT)}</dd>
        </div>
      </dl>
      {PREIS_HINWEIS && <p className="hinweis">{PREIS_HINWEIS}</p>}
      <p className="hinweis">
        Sie zahlen per Überweisung. Die Bankverbindung sehen Sie direkt nach der Bestellung. Informationen zur Verarbeitung Ihrer Daten finden Sie in der{' '}
        <a href={VEREIN.datenschutz} target="_blank">
          Datenschutzerklärung
        </a>
        .
      </p>

      <p className="meldung" role="alert">
        {meldung}
      </p>
      <button type="submit" className="haupt" disabled={sendet}>
        {sendet ? 'Wird gesendet' : 'Zahlungspflichtig bestellen'}
      </button>
      <button type="button" className="neben" onClick={onZurueck} disabled={sendet}>
        Zurück zur Auswahl
      </button>
    </form>
  );
}
