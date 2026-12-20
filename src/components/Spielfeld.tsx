'use client';

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { feldName } from '../lib/feld.ts';
import type { Pinsel, Szene, Zeiger } from '../szene/szene.ts';

export interface SpielfeldGriff {
  zeigeFelder: (felder: number[]) => void;
  zeigeUebersicht: () => void;
}

interface Props {
  ref: Ref<SpielfeldGriff>;
  belegt: ReadonlySet<number>;
  auswahl: ReadonlySet<number>;
  namen: ReadonlyMap<number, string>;
  geladen: boolean;
  pinsel: Pinsel;
  gesperrt: boolean;
  onWahl: (felder: number[]) => void;
}

export function Spielfeld({ ref, belegt, auswahl, namen, geladen, pinsel, gesperrt, onWahl }: Props) {
  const behaelter = useRef<HTMLDivElement>(null);
  const [szene, setSzene] = useState<Szene | null>(null);
  const [zeiger, setZeiger] = useState<Zeiger | null>(null);
  const [fehler, setFehler] = useState(false);
  const wahl = useRef(onWahl);
  useEffect(() => {
    wahl.current = onWahl;
  });

  useEffect(() => {
    let weg = false;
    let aktuelle: Szene | null = null;
    (async () => {
      try {
        // Die Texturen im Stadion brauchen die geladene Schrift
        const [{ Szene }] = await Promise.all([import('../szene/szene.ts'), document.fonts.ready]);
        if (weg) return;
        aktuelle = new Szene(behaelter.current!, { onWahl: (f) => wahl.current(f), onZeiger: setZeiger });
        setSzene(aktuelle);
      } catch (f) {
        console.error(f);
        if (!weg) setFehler(true);
      }
    })();
    return () => {
      weg = true;
      aktuelle?.zerstoere();
    };
  }, []);

  useEffect(() => {
    if (geladen) szene?.setzeStand(belegt, auswahl);
  }, [szene, geladen, belegt, auswahl]);
  useEffect(() => szene?.setzeNamen(namen), [szene, namen]);
  useEffect(() => szene?.setzePinsel(pinsel), [szene, pinsel]);
  useEffect(() => szene?.setzeGesperrt(gesperrt), [szene, gesperrt]);

  useImperativeHandle(
    ref,
    () => ({
      zeigeFelder: (felder) => szene?.zeigeFelder(felder),
      zeigeUebersicht: () => szene?.zeigeUebersicht(),
    }),
    [szene],
  );

  const status = zeiger && (auswahl.has(zeiger.feld)
    ? 'Ihre Auswahl'
    : belegt.has(zeiger.feld)
      ? (namen.get(zeiger.feld) ?? 'Nicht mehr verfügbar')
      : zeiger.zuWeit
        ? 'Klicken zum Heranzoomen'
        : 'Frei');

  return (
    <section className="spielfeld" aria-label="Spielfeld in 3D">
      <div ref={behaelter} className="leinwand" />
      {!szene && !fehler && <p className="ladehinweis">Stadion wird geladen</p>}
      {fehler && (
        <p className="ladehinweis">
          Ihr Browser kann die 3D Ansicht nicht anzeigen. Sie können trotzdem buchen: Geben Sie einfach die gewünschte Anzahl ein
          und lassen Sie sich freie Felder vorschlagen.
        </p>
      )}
      {zeiger && (
        <div className="zeiger" style={{ left: zeiger.x, top: zeiger.y }}>
          <strong>{status}</strong>
          <span>Feld {feldName(zeiger.feld)}</span>
        </div>
      )}
      {szene && (
        <>
          <ul className="legende" aria-label="Legende">
            <li className="frei">Frei</li>
            <li className="auswahl">Ihre Auswahl</li>
            <li className="belegt">Vergeben</li>
          </ul>
          <div className="ansicht">
            <button type="button" onClick={() => szene.zeigeUebersicht()}>
              Übersicht
            </button>
            <button type="button" onClick={() => szene.zeigeVonOben()}>
              Von oben
            </button>
          </div>
        </>
      )}
    </section>
  );
}
