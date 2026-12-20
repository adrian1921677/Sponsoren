'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { trageListeEin } from '../app/verwaltung/aktionen.ts';

export function Eintragen() {
  const [liste, setListe] = useState('');
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null);
  const [laeuft, starte] = useTransition();

  function absenden(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const daten = new FormData(e.currentTarget);
    starte(async () => {
      const ergebnis = await trageListeEin(liste, daten.has('bezahlt'), daten.has('sichtbar'));
      setMeldung(ergebnis);
      if (ergebnis.ok) setListe('');
    });
  }

  return (
    <details className="eintragen">
      <summary>Patenschaften selbst eintragen</summary>
      <form onSubmit={absenden}>
        <div className="eingabe">
          <label htmlFor="liste">Eine Zeile je Pate: Name, Doppelpunkt, Felder</label>
          <textarea
            id="liste"
            rows={6}
            value={liste}
            onChange={(e) => setListe(e.target.value)}
            placeholder={'Erika Muster: C4 bis C28\nMuster GmbH: J15, K15\nMax Muster: D'}
            aria-describedby="listeHilfe"
            required
          />
          <p id="listeHilfe" className="hinweis">
            D allein steht für die ganze Spalte D, N15 bis Q17 für alle Felder dazwischen.
          </p>
        </div>
        <label>
          <input type="checkbox" name="bezahlt" /> Schon bezahlt
        </label>
        <label>
          <input type="checkbox" name="sichtbar" /> Name öffentlich auf dem Platz zeigen, die Einwilligung liegt vor
        </label>
        <p className="meldung" role={meldung?.ok ? 'status' : 'alert'}>
          {meldung?.text}
        </p>
        <button disabled={laeuft}>{laeuft ? 'Wird eingetragen' : 'Eintragen'}</button>
      </form>
    </details>
  );
}
