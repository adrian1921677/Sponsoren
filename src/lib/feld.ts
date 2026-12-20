import { FELD_QM, MAX_FELDER, PLATZ } from '../verein.ts';

const { spalten, reihen } = PLATZ;

export const ANZAHL_FELDER = spalten * reihen;
/** Größe eines Feldes in Metern. */
export const FELD = { breite: PLATZ.laenge / spalten, hoehe: PLATZ.breite / reihen };

export const feldNummer = (spalte: number, reihe: number) => reihe * spalten + spalte;
export const spalteVon = (feld: number) => feld % spalten;
export const reiheVon = (feld: number) => Math.floor(feld / spalten);
export const buchstabe = (spalte: number) => String.fromCharCode(65 + spalte);

/** Bezeichnung wie auf dem Plan, zum Beispiel "C4". */
export const feldName = (feld: number) => `${buchstabe(spalteVon(feld))}${reiheVon(feld) + 1}`;

export const istFeld = (wert: unknown): wert is number =>
  Number.isInteger(wert) && (wert as number) >= 0 && (wert as number) < ANZAHL_FELDER;

/** Prüft eine Liste vom Client. Liefert sie sortiert und ohne Doppelte, sonst null. */
export function pruefeFelder(wert: unknown): number[] | null {
  if (!Array.isArray(wert) || wert.length > MAX_FELDER || !wert.every(istFeld)) return null;
  return [...new Set(wert)].sort((a, b) => a - b);
}

export const euro = (cent: number) =>
  (cent / 100).toLocaleString('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: cent % 100 ? 2 : 0,
  });

export const zahl = (n: number) => n.toLocaleString('de-DE');
export const anzahlFelder = (n: number) => (n === 1 ? '1 Feld' : `${zahl(n)} Felder`);

/** Anzahl mit Fläche, zum Beispiel "5 Felder, 50 m²". */
export const umfang = (n: number) => `${anzahlFelder(n)}, ${zahl(n * FELD_QM)} m²`;

/** Zusammenhängende Felder je Spalte als [Spalte, erste Reihe, letzte Reihe]. */
export function bloecke(felder: Iterable<number>): [spalte: number, von: number, bis: number][] {
  const ergebnis: [number, number, number][] = [];
  const sortiert = [...felder].sort((a, b) => spalteVon(a) - spalteVon(b) || a - b);
  for (const feld of sortiert) {
    const letzter = ergebnis.at(-1);
    if (letzter && letzter[0] === spalteVon(feld) && letzter[2] === reiheVon(feld) - 1) letzter[2]++;
    else ergebnis.push([spalteVon(feld), reiheVon(feld), reiheVon(feld)]);
  }
  return ergebnis;
}

/** Fasst Felder lesbar zusammen, etwa "C4 bis C28". */
export const beschreibe = (felder: Iterable<number>): string[] =>
  bloecke(felder).map(([s, von, bis]) =>
    von === bis ? `${buchstabe(s)}${von + 1}` : `${buchstabe(s)}${von + 1} bis ${buchstabe(s)}${bis + 1}`,
  );

/**
 * Liest Angaben wie "C4 bis C28, J15" oder "N15 bis Q17" (Rechteck) oder "D" (ganze Spalte).
 * Liefert null, wenn etwas nicht verständlich ist.
 */
export function leseFelder(text: string): number[] | null {
  const felder = new Set<number>();
  for (const teil of text.split(/[,;]/).map((t) => t.trim()).filter(Boolean)) {
    const ganz = /^([a-z])$/i.exec(teil);
    const t = ganz ?? /^([a-z])\s*(\d{1,2})(?:\s*(?:bis|-|–)\s*([a-z])?\s*(\d{1,2}))?$/i.exec(teil);
    if (!t) return null;
    const nummer = (b: string) => b.toUpperCase().charCodeAt(0) - 65;
    const s0 = nummer(t[1]);
    const s1 = t[3] ? nummer(t[3]) : s0;
    const r0 = ganz ? 0 : Number(t[2]) - 1;
    const r1 = ganz ? reihen - 1 : t[4] ? Number(t[4]) - 1 : r0;
    if (s1 < s0 || r1 < r0 || r0 < 0 || s1 >= spalten || r1 >= reihen) return null;
    for (let s = s0; s <= s1; s++) for (let r = r0; r <= r1; r++) felder.add(feldNummer(s, r));
  }
  return felder.size ? [...felder].sort((a, b) => a - b) : null;
}

/** Liest eine Liste mit Zeilen wie "Name: C4 bis C28". Bei Fehlern kommt die betroffene Zeile zurück. */
export function leseListe(text: string): { eintraege: { name: string; felder: number[] }[] } | { fehler: string } {
  const eintraege: { name: string; felder: number[] }[] = [];
  for (const zeile of text.split('\n').map((z) => z.trim()).filter(Boolean)) {
    const trenner = zeile.lastIndexOf(':');
    const name = zeile.slice(0, Math.max(trenner, 0)).trim();
    const felder = leseFelder(zeile.slice(trenner + 1));
    if (!name || name.length > 120 || !felder) return { fehler: zeile };
    eintraege.push({ name, felder });
  }
  return { eintraege };
}

/** Sucht möglichst mittig eine zusammenhängende freie Fläche mit genau n Feldern. */
export function schlageVor(n: number, belegt: ReadonlySet<number>): number[] {
  const abstand = (s: number, r: number) =>
    Math.hypot((s - (spalten - 1) / 2) * FELD.breite, (r - (reihen - 1) / 2) * FELD.hoehe);
  // Auf dem Rasen soll die Fläche ungefähr quadratisch sein
  const quadrat = Math.ceil(Math.sqrt((n * FELD.hoehe) / FELD.breite));

  for (const b of new Set([quadrat, quadrat + 1, Math.ceil(n / reihen), n])) {
    const h = Math.ceil(n / b);
    if (b > spalten || h > reihen) continue;
    let bestes: number[] | null = null;
    let besterAbstand = Infinity;
    for (let r = 0; r + h <= reihen; r++) {
      for (let s = 0; s + b <= spalten; s++) {
        const d = abstand(s + (b - 1) / 2, r + (h - 1) / 2);
        if (d >= besterAbstand) continue;
        const felder: number[] = [];
        for (let i = 0; i < n; i++) {
          const feld = feldNummer(s + Math.floor(i / h), r + (i % h));
          if (belegt.has(feld)) break;
          felder.push(feld);
        }
        if (felder.length === n) {
          bestes = felder;
          besterAbstand = d;
        }
      }
    }
    if (bestes) return bestes;
  }

  return Array.from({ length: ANZAHL_FELDER }, (_, i) => i)
    .filter((feld) => !belegt.has(feld))
    .sort((a, b) => abstand(spalteVon(a), reiheVon(a)) - abstand(spalteVon(b), reiheVon(b)))
    .slice(0, n);
}
