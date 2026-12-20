// Alle Angaben, die der Verein festlegt, stehen in dieser Datei.

export const VEREIN = {
  name: 'VfL Gennebreck 1923 e.V.',
  kurz: 'VfL Gennebreck',
  email: 'info@vflgennebreck.de',
  website: 'https://www.vflgennebreck.de',
  impressum: 'https://www.vflgennebreck.de/impressum/',
  datenschutz: 'https://www.vflgennebreck.de/datenschutz/',
};

export const ENTWICKLER = {
  name: 'Adrian',
  email: 'adrian@abdullahu.de',
  telefon: '',
};

export const JAHR = 2027;

/** Einteilung wie auf dem Plan im Vereinsheim: Spalten A bis T, Reihen 1 bis 31. Maße in Metern. */
export const PLATZ = { spalten: 20, reihen: 31, laenge: 95, breite: 65 };

/** Größe eines Feldes. Rechnerisch sind es 4,75 x 2,10 m, also gerundet 10 m². */
export const FELD_QM = 10;

/** Preis je Quadratmeter und je Feld in Cent. */
export const PREIS_QM_CENT = 2000;
export const PREIS_CENT = PREIS_QM_CENT * FELD_QM;

/** Steht unter der Summe, zum Beispiel "inkl. 19 % MwSt." oder "umsatzsteuerfrei". */
export const PREIS_HINWEIS: string = '';

/** Wie viele Felder eine Bestellung im Internet höchstens enthalten darf. */
export const MAX_FELDER = 62;

/** So lange bleibt eine Auswahl für andere gesperrt, bevor sie wieder frei wird. */
export const HALTEZEIT_MINUTEN = 15;
