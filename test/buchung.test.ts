import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.LOKALE_DB = 'memory://';
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;

const { abfrage } = await import('../src/lib/db.ts');
const b = await import('../src/lib/buchung.ts');
const { ANZAHL_FELDER, FELD, beschreibe, feldName, leseFelder, pruefeFelder, schlageVor } = await import('../src/lib/feld.ts');
const { pruefeKundendaten } = await import('../src/lib/kundendaten.ts');
const { sendeBestellmails } = await import('../src/lib/mail.ts');
const { FELD_QM, HALTEZEIT_MINUTEN, KONTO, MAX_FELDER, PLATZ, PREIS_CENT } = await import('../src/verein.ts');

const kunde = {
  firma: 'Muster GmbH', ansprechpartner: 'Kim Muster', strasse: 'Testweg 1', plz: '45549', ort: 'Sprockhövel',
  email: 'kim@example.com', telefon: '', anzeigename: 'Muster GmbH', nachricht: '',
};

test('ein Feld geht nur an die erste Sitzung', async () => {
  const [erste, zweite] = await Promise.all([b.setzeAuswahl('a', 'ip1', [1, 2, 3]), b.setzeAuswahl('b', 'ip2', [3, 4])]);
  assert.deepEqual(erste.felder, [1, 2, 3]);
  assert.deepEqual(zweite, { felder: [4], verloren: [3], restSekunden: HALTEZEIT_MINUTEN * 60 });
});

test('abgewählte Felder werden sofort frei', async () => {
  await b.setzeAuswahl('a', 'ip1', [1]);
  assert.deepEqual((await b.setzeAuswahl('b', 'ip2', [2, 3, 4])).verloren, []);
});

test('abgelaufene Auswahl kann übernommen und nicht mehr bestellt werden', async () => {
  await abfrage(`update plaetze set reserviert_bis = now() - interval '1 second' where sitzung = 'a'`);
  await assert.rejects(b.bestelle('a', [1], PREIS_CENT, kunde), /abgelaufen/);
  assert.deepEqual((await b.setzeAuswahl('b', 'ip2', [1, 2])).felder, [1, 2]);
});

test('bestellte Felder sind fest vergeben, Name erscheint erst nach Zahlung', async () => {
  const bestellung = await b.bestelle('b', [1, 2], PREIS_CENT, kunde);
  assert.equal(bestellung.summe_cent, 2 * PREIS_CENT);
  assert.deepEqual((await b.setzeAuswahl('b', 'ip2', [1])).verloren, [1]);
  assert.deepEqual((await b.setzeAuswahl('c', 'ip3', [2])).verloren, [2]);
  assert.deepEqual(await b.ladeStand(), { belegt: [1, 2], namen: [] });
  await b.markiereBezahlt(bestellung.id);
  assert.deepEqual((await b.ladeStand()).namen, [['Muster GmbH', [1, 2]]]);
  await b.storniere(bestellung.id);
  assert.deepEqual((await b.ladeStand()).belegt, []);
});

test('falscher Preis und fremde Felder werden abgelehnt', async () => {
  await b.setzeAuswahl('d', 'ip4', [10]);
  await assert.rejects(b.bestelle('d', [10], 1, kunde), /Preis/);
  await assert.rejects(b.bestelle('d', [10, 11], PREIS_CENT, kunde), /abgelaufen/);
});

test('ein Anschluss kann nicht den ganzen Platz blockieren', async () => {
  const block = (n: number) => Array.from({ length: MAX_FELDER }, (_, i) => 100 + n * MAX_FELDER + i);
  await b.setzeAuswahl('x1', 'ip9', block(0));
  await b.setzeAuswahl('x2', 'ip9', block(1));
  await assert.rejects(b.setzeAuswahl('x3', 'ip9', block(2)), /zu viele/);
  for (const sitzung of ['x1', 'x2']) await b.setzeAuswahl(sitzung, 'ip9', []);
});

test('der Verein trägt Patenschaften selbst ein', async () => {
  const felder = (text: string) => leseFelder(text)!;
  await b.trageEin([{ name: 'Kim', felder: felder('T1 bis T5') }, { name: 'Alex', felder: felder('T6') }], true, false);
  assert.deepEqual((await b.ladeStand()).namen, []);
  await assert.rejects(b.trageEin([{ name: 'Robin', felder: felder('T5 bis T8') }], false, false), /Nicht mehr frei: T5 bis T6/);
  await assert.rejects(b.trageEin([{ name: 'Robin', felder: felder('T9') }, { name: 'Toni', felder: felder('T9') }], false, false), /Doppelt/);
  const kim = (await b.ladeBestellungen()).find((x) => x.firma === 'Kim')!;
  await b.zeigeName(kim.id, true);
  assert.deepEqual((await b.ladeStand()).namen, [['Kim', felder('T1 bis T5')]]);
});

test('der Verein ändert eine Patenschaft', async () => {
  const felder = (text: string) => leseFelder(text)!;
  const finde = async (name: string) => (await b.ladeBestellungen()).find((x) => x.firma === name)!;
  const kim = await finde('Kim');
  await assert.rejects(b.aendere(kim.id, kunde, felder('T4 bis T6')), /Nicht mehr frei: T6/);
  assert.deepEqual((await finde('Kim')).felder, felder('T1 bis T5'));

  const { nachher, summeGeaendert } = await b.aendere(kim.id, { ...kunde, firma: 'Kim Neu' }, felder('T4, T5, S1'));
  assert.equal(nachher.summe_cent, 3 * PREIS_CENT);
  assert.equal(summeGeaendert, true);
  const { belegt } = await b.ladeStand();
  assert.deepEqual(felder('T1 bis T5, S1').filter((f) => belegt.includes(f)), felder('T4, T5, S1'));

  await b.markiereOffen(kim.id);
  assert.equal((await finde('Kim Neu')).status, 'offen');
  await b.storniere(kim.id);
  await assert.rejects(b.aendere(kim.id, kunde, felder('T4')), /gibt es nicht mehr/);
});

test('Eingaben werden geprüft', () => {
  assert.equal(pruefeFelder([-1]), null);
  assert.equal(pruefeFelder([1.5]), null);
  assert.equal(pruefeFelder('1'), null);
  assert.deepEqual(pruefeFelder([2, 1, 2]), [1, 2]);
  assert.deepEqual(pruefeKundendaten(kunde).fehler, {});
  assert.deepEqual(Object.keys(pruefeKundendaten({ ...kunde, email: 'kim@', plz: '' }).fehler), ['plz', 'email']);
});

test('Felder heißen wie auf dem Plan', () => {
  assert.equal(ANZAHL_FELDER, 620);
  assert.equal(feldName(0), 'A1');
  assert.equal(feldName(619), 'T31');
  assert.deepEqual(beschreibe(leseFelder('C4 bis C28, J15, j16')!), ['C4 bis C28', 'J15 bis J16']);
  assert.equal(leseFelder('C4 bis 28')!.length, 25);
  assert.equal(leseFelder('N15-Q17')!.length, 12);
  assert.equal(leseFelder('D')!.length, 31);
  for (const falsch of ['', 'U1', 'A32', 'A0', 'C9 bis C4', 'Hallo']) assert.equal(leseFelder(falsch), null, falsch);
});

test('die IBAN ist gültig', () => {
  const iban = KONTO.iban.replaceAll(' ', '');
  const ziffern = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (z) => String(z.charCodeAt(0) - 55));
  assert.equal(iban.length, 22);
  assert.equal(BigInt(ziffern) % 97n, 1n);
});

test('die Bestätigung nennt die Bankverbindung mit dem Namen des Käufers', async (t) => {
  const mails: { to: string; text: string }[] = [];
  t.mock.method(globalThis, 'fetch', async (_: string, anfrage: RequestInit) => {
    mails.push(JSON.parse(String(anfrage.body)));
    return new Response('{}');
  });
  Object.assign(process.env, { RESEND_API_KEY: 'test', MAIL_VON: 'verein@example.com' });
  t.after(() => ['RESEND_API_KEY', 'MAIL_VON'].forEach((name) => delete process.env[name]));

  await b.setzeAuswahl('mail', 'ip9', [600, 601]);
  assert.equal(await sendeBestellmails(await b.bestelle('mail', [600, 601], PREIS_CENT, kunde)), true);
  const { text } = mails.find((m) => m.to === kunde.email)!;
  assert.match(text, /IBAN: DE47 4545 1555 0009 6108 66\nBetrag: 40\s€\nVerwendungszweck: Muster GmbH\n/);
});

test('das Raster füllt den Platz von 95 x 65 m', () => {
  assert.equal(FELD.breite * PLATZ.spalten, 95);
  assert.equal(FELD.hoehe * PLATZ.reihen, 65);
  assert.equal(Math.round(FELD.breite * FELD.hoehe), FELD_QM);
  assert.equal(PREIS_CENT, 2_000);
});

test('Vorschläge überschneiden sich nicht', () => {
  const erster = schlageVor(24, new Set());
  const zweiter = schlageVor(24, new Set(erster));
  assert.equal(new Set([...erster, ...zweiter]).size, 48);
  assert.equal(schlageVor(MAX_FELDER, new Set()).length, MAX_FELDER);
});
