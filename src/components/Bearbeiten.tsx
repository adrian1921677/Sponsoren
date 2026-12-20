'use client';

import { useId, useState, useTransition, type FormEvent } from 'react';
import { speichere } from '../app/verwaltung/aktionen.ts';
import type { Kundendaten } from '../lib/buchung.ts';

const EINGABEN: [name: keyof Kundendaten, label: string, max: number][] = [
  ['firma', 'Firma oder Name', 120],
  ['anzeigename', 'Name auf dem Platz', 60],
  ['ansprechpartner', 'Ansprechpartner', 120],
  ['strasse', 'Straße und Hausnummer', 120],
  ['plz', 'PLZ', 10],
  ['ort', 'Ort', 80],
  ['email', 'E-Mail', 200],
  ['telefon', 'Telefon', 40],
];

export function Bearbeiten({ id, felder, daten }: { id: string; felder: string; daten: Kundendaten }) {
  const [offen, setOffen] = useState(false);
  const [meldung, setMeldung] = useState('');
  const [laeuft, starte] = useTransition();
  const kennung = useId();

  function absenden(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const eingabe = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    starte(async () => {
      const ergebnis = await speichere(id, eingabe);
      setMeldung(ergebnis.text);
      if (ergebnis.ok) setOffen(false);
    });
  }

  if (!offen) {
    return (
      <div className="bearbeiten">
        <button
          type="button"
          onClick={() => {
            setMeldung('');
            setOffen(true);
          }}
        >
          Bearbeiten
        </button>
        <span role="status">{meldung}</span>
      </div>
    );
  }

  return (
    <form className="bearbeiten" onSubmit={absenden}>
      <div className="eingabe breit">
        <label htmlFor={`${kennung}felder`}>Felder, zum Beispiel C4 bis C28, J15</label>
        <input id={`${kennung}felder`} name="felder" defaultValue={felder} autoFocus required />
      </div>
      {EINGABEN.map(([name, label, max]) => (
        <div className="eingabe" key={name}>
          <label htmlFor={kennung + name}>{label}</label>
          <input id={kennung + name} name={name} defaultValue={daten[name]} maxLength={max} required={name === 'firma'} />
        </div>
      ))}
      <div className="eingabe breit">
        <label htmlFor={`${kennung}nachricht`}>Notiz</label>
        <textarea id={`${kennung}nachricht`} name="nachricht" rows={2} maxLength={1000} defaultValue={daten.nachricht} />
      </div>
      <p className="meldung breit" role="alert">
        {meldung}
      </p>
      <div className="breit">
        <button disabled={laeuft}>{laeuft ? 'Wird gespeichert' : 'Speichern'}</button>{' '}
        <button type="button" onClick={() => setOffen(false)} disabled={laeuft}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}
