'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Stand } from '../lib/buchung.ts';
import { MAX_FELDER } from '../verein.ts';

const ABRUF_MS = 6000;
/** Der öffentliche Stand kann kurz veraltet sein. So lange gilt ein selbst freigegebenes Feld als frei. */
const NACHLAUF_MS = 10_000;

const OFFLINE = 'Keine Verbindung zum Server. Bitte versuchen Sie es noch einmal.';

/** Hält die eigene Auswahl und den Stand aller anderen mit dem Server abgeglichen. */
export function useAuswahl(aktiv: boolean) {
  const [auswahl, setAuswahl] = useState<ReadonlySet<number>>(new Set());
  const [belegt, setBelegt] = useState<ReadonlySet<number>>(new Set());
  const [namen, setNamen] = useState<ReadonlyMap<number, string>>(new Map());
  const [ablauf, setAblauf] = useState(0);
  const [meldung, setMeldung] = useState('');
  const [gesichert, setGesichert] = useState(true);
  const [geladen, setGeladen] = useState(false);

  const ziel = useRef(new Set<number>());
  const bestaetigt = useRef<number[]>([]);
  const freigegeben = useRef(new Map<number, number>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const sendet = useRef(false);
  const namenStand = useRef('[]');

  const uebernimm = useCallback((neu: Iterable<number>) => {
    const menge = new Set(neu);
    for (const feld of ziel.current) if (!menge.has(feld)) freigegeben.current.set(feld, Date.now());
    for (const feld of menge) freigegeben.current.delete(feld);
    ziel.current = menge;
    setAuswahl(menge);
  }, []);

  const ladeStand = useCallback(async () => {
    const antwort = await fetch('/api/plaetze').catch(() => null);
    if (!antwort?.ok) return false;
    const stand: Stand = await antwort.json();
    const jetzt = Date.now();
    for (const [feld, zeit] of freigegeben.current) if (jetzt - zeit > NACHLAUF_MS) freigegeben.current.delete(feld);
    setBelegt(new Set(stand.belegt.filter((feld) => !ziel.current.has(feld) && !freigegeben.current.has(feld))));
    // Nur bei einer Änderung, sonst wird die Beschriftung bei jedem Abruf neu gezeichnet
    const kennung = JSON.stringify(stand.namen);
    if (kennung !== namenStand.current) {
      namenStand.current = kennung;
      setNamen(new Map(stand.namen.flatMap(([name, felder]) => felder.map((feld) => [feld, name] as const))));
    }
    setGeladen(true);
    return true;
  }, []);

  const sende = useCallback(async () => {
    if (sendet.current) return;
    sendet.current = true;
    let stand: Set<number>;
    do {
      stand = ziel.current;
      const antwort = await fetch('/api/auswahl', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ felder: [...stand] }),
      }).catch(() => null);
      const inhalt = await antwort?.json().catch(() => null);

      if (!antwort?.ok || !inhalt) {
        setMeldung(inhalt?.meldung ?? OFFLINE);
        uebernimm(bestaetigt.current);
        break;
      }
      bestaetigt.current = inhalt.felder;
      setAblauf(inhalt.restSekunden ? Date.now() + inhalt.restSekunden * 1000 : 0);
      if (inhalt.verloren.length) {
        const verloren = new Set<number>(inhalt.verloren);
        const unveraendert = ziel.current === stand;
        ziel.current = new Set([...ziel.current].filter((feld) => !verloren.has(feld)));
        if (unveraendert) stand = ziel.current;
        setAuswahl(ziel.current);
        setBelegt((alt) => new Set([...alt, ...verloren]));
        setMeldung(
          verloren.size === 1
            ? 'Ein Feld wurde gerade von jemand anderem ausgewählt.'
            : `${verloren.size} Felder wurden gerade von jemand anderem ausgewählt.`,
        );
      }
    } while (ziel.current !== stand);
    sendet.current = false;
    setGesichert(true);
  }, [uebernimm]);

  const setze = useCallback(
    (neu: Iterable<number>) => {
      uebernimm(neu);
      setMeldung('');
      setGesichert(false);
      clearTimeout(timer.current);
      timer.current = setTimeout(sende, 180);
    },
    [sende, uebernimm],
  );

  /** Das erste Feld entscheidet, ob die Fläche dazukommt oder abgewählt wird. */
  const schalte = useCallback(
    (felder: number[]) => {
      const neu = new Set(ziel.current);
      if (neu.has(felder[0])) for (const feld of felder) neu.delete(feld);
      else for (const feld of felder) if (!belegt.has(feld)) neu.add(feld);
      if (neu.size > MAX_FELDER) {
        setMeldung(`Online sind höchstens ${MAX_FELDER} Felder je Bestellung möglich.`);
        return;
      }
      setze(neu);
    },
    [belegt, setze],
  );

  /** Nach der Bestellung: Plätze gehören fest zur Bestellung, die Auswahl beginnt von vorn. */
  const abschliessen = useCallback(() => {
    const fertig = ziel.current;
    ziel.current = new Set();
    bestaetigt.current = [];
    setAuswahl(ziel.current);
    setAblauf(0);
    setMeldung('');
    setBelegt((alt) => new Set([...alt, ...fertig]));
  }, []);

  useEffect(() => {
    (async () => {
      const eigene = await fetch('/api/auswahl')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (eigene?.felder.length && !ziel.current.size) {
        bestaetigt.current = eigene.felder;
        uebernimm(eigene.felder);
        setAblauf(Date.now() + eigene.restSekunden * 1000);
      }
      if (!(await ladeStand())) setMeldung('Die Felder konnten nicht geladen werden. Bitte laden Sie die Seite neu.');
    })();
    const takt = setInterval(() => !document.hidden && ladeStand(), ABRUF_MS);
    const sichtbar = () => !document.hidden && ladeStand();
    document.addEventListener('visibilitychange', sichtbar);
    return () => {
      clearInterval(takt);
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', sichtbar);
    };
  }, [ladeStand, uebernimm]);

  useEffect(() => {
    if (!ablauf || !aktiv) return;
    const t = setTimeout(() => {
      bestaetigt.current = [];
      uebernimm([]);
      setAblauf(0);
      setMeldung('Die Reservierungszeit ist abgelaufen. Ihre Felder sind wieder frei.');
      ladeStand();
    }, ablauf - Date.now());
    return () => clearTimeout(t);
  }, [ablauf, aktiv, ladeStand, uebernimm]);

  return { auswahl, belegt, namen, ablauf, meldung, setMeldung, gesichert, geladen, setze, schalte, abschliessen, ladeStand };
}
