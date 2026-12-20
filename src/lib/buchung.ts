import { HALTEZEIT_MINUTEN, MAX_FELDER, PREIS_CENT } from '../verein.ts';
import { abfrage, transaktion, type Abfrage } from './db.ts';
import { beschreibe } from './feld.ts';

export interface Kundendaten {
  firma: string;
  ansprechpartner: string;
  strasse: string;
  plz: string;
  ort: string;
  email: string;
  telefon: string;
  anzeigename: string;
  nachricht: string;
}

export interface Bestellung extends Kundendaten {
  id: string;
  nr: number;
  status: 'offen' | 'bezahlt' | 'storniert';
  felder: number[];
  preis_cent: number;
  summe_cent: number;
  erstellt: Date;
  bezahlt_am: Date | null;
  storniert_am: Date | null;
}

export interface Stand {
  belegt: number[];
  namen: [name: string, felder: number[]][];
}

export class BuchungsFehler extends Error {}

/**
 * Änderungen an den Plätzen laufen strikt nacheinander. Sonst können sich zwei Besucher
 * gegenseitig blockieren, wenn jeder ein Feld freigibt, das der andere gerade haben will.
 */
const nacheinander = (q: Abfrage) => q(`select pg_advisory_xact_lock(1923)`);

/** Öffentlicher Stand: alle nicht verfügbaren Felder und freigegebene Namen. */
export async function ladeStand(): Promise<Stand> {
  const zeilen = await abfrage<{ feld: number; id: string | null; name: string | null }>(
    `select p.feld, b.id, case when b.status = 'bezahlt' then b.anzeigename end as name
       from plaetze p left join bestellungen b on b.id = p.bestellung_id
      where p.bestellung_id is not null or p.reserviert_bis > now()
      order by p.feld`,
  );
  const namen = new Map<string, [string, number[]]>();
  for (const { feld, id, name } of zeilen) {
    if (!id || !name) continue;
    if (!namen.has(id)) namen.set(id, [name, []]);
    namen.get(id)![1].push(feld);
  }
  return { belegt: zeilen.map((z) => z.feld), namen: [...namen.values()] };
}

export async function ladeAuswahl(sitzung: string) {
  const zeilen = await abfrage<{ feld: number; rest: number }>(
    `select feld, extract(epoch from reserviert_bis - now())::int as rest
       from plaetze
      where sitzung = $1 and bestellung_id is null and reserviert_bis > now()
      order by feld`,
    [sitzung],
  );
  return { felder: zeilen.map((z) => z.feld), restSekunden: zeilen.length ? Math.min(...zeilen.map((z) => z.rest)) : 0 };
}

/**
 * Setzt die komplette Auswahl einer Sitzung. Felder, die nicht mehr enthalten sind,
 * werden frei. Liefert die Felder, die jemand anderes schneller hatte, in "verloren".
 */
export async function setzeAuswahl(sitzung: string, ipHash: string, felder: number[]) {
  return transaktion(async (q) => {
    await nacheinander(q);

    await q(`delete from plaetze where sitzung = $1 and bestellung_id is null and not (feld = any($2::int[]))`, [
      sitzung,
      felder,
    ]);
    if (!felder.length) return { felder: [], verloren: [], restSekunden: 0 };

    const [{ anzahl }] = await q<{ anzahl: number }>(
      `select count(*)::int as anzahl from plaetze
        where ip_hash = $1 and sitzung <> $2 and bestellung_id is null and reserviert_bis > now()`,
      [ipHash, sitzung],
    );
    if (anzahl + felder.length > MAX_FELDER * 2) {
      throw new BuchungsFehler(
        'Über Ihren Anschluss sind bereits zu viele Felder ausgewählt. Bitte versuchen Sie es später noch einmal.',
      );
    }

    // Abgelaufene Reservierungen anderer werden dabei übernommen.
    const gesichert = await q<{ feld: number }>(
      `insert into plaetze as p (feld, sitzung, ip_hash, reserviert_bis)
       select f, $1, $2, now() + make_interval(mins => $4::int) from unnest($3::int[]) as f order by f
       on conflict (feld) do update
         set sitzung = excluded.sitzung, ip_hash = excluded.ip_hash, reserviert_bis = excluded.reserviert_bis
         where p.bestellung_id is null and (p.sitzung = excluded.sitzung or p.reserviert_bis <= now())
       returning feld`,
      [sitzung, ipHash, felder, HALTEZEIT_MINUTEN],
    );
    const meine = new Set(gesichert.map((z) => z.feld));
    return {
      felder: [...meine].sort((a, b) => a - b),
      verloren: felder.filter((f) => !meine.has(f)),
      restSekunden: meine.size ? HALTEZEIT_MINUTEN * 60 : 0,
    };
  });
}

/** Macht aus der Auswahl eine verbindliche Bestellung. Alles oder nichts. */
export async function bestelle(sitzung: string, felder: number[], preisCent: number, daten: Kundendaten) {
  if (!felder.length) throw new BuchungsFehler('Bitte wählen Sie zuerst Felder aus.');
  if (preisCent !== PREIS_CENT) throw new BuchungsFehler('Der Preis hat sich geändert. Bitte laden Sie die Seite neu.');

  return transaktion(async (q) => {
    await nacheinander(q);
    const gehalten = await q<{ feld: number }>(
      `select feld from plaetze
        where sitzung = $1 and bestellung_id is null and reserviert_bis > now() and feld = any($2::int[])
        for update`,
      [sitzung, felder],
    );
    if (gehalten.length !== felder.length) {
      throw new BuchungsFehler('Ihre Auswahl ist abgelaufen. Bitte wählen Sie die Felder noch einmal aus.');
    }
    const d = daten;
    const [bestellung] = await q<Bestellung>(
      `insert into bestellungen
         (firma, ansprechpartner, strasse, plz, ort, email, telefon, anzeigename, nachricht, felder, preis_cent, summe_cent)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::int[], $11, $12) returning *`,
      [
        d.firma, d.ansprechpartner, d.strasse, d.plz, d.ort, d.email, d.telefon, d.anzeigename, d.nachricht,
        felder, PREIS_CENT, PREIS_CENT * felder.length,
      ],
    );
    await q(
      `update plaetze set bestellung_id = $1, reserviert_bis = null, ip_hash = ''
        where sitzung = $2 and feld = any($3::int[])`,
      [bestellung.id, sitzung, felder],
    );
    return bestellung;
  });
}

export const bestellnummer = (b: Pick<Bestellung, 'nr' | 'erstellt'>) =>
  `VFL${new Date(b.erstellt).getFullYear()}${String(b.nr).padStart(4, '0')}`;

export const ladeBestellungen = () => abfrage<Bestellung>(`select * from bestellungen order by nr desc`);

export const markiereBezahlt = (id: string) =>
  abfrage(`update bestellungen set status = 'bezahlt', bezahlt_am = now() where id = $1 and status = 'offen'`, [id]);

/** Falls eine Zahlung versehentlich eingetragen wurde. */
export const markiereOffen = (id: string) =>
  abfrage(`update bestellungen set status = 'offen', bezahlt_am = null where id = $1 and status = 'bezahlt'`, [id]);

/** Gibt die Plätze wieder frei, die Bestellung selbst bleibt zur Dokumentation stehen. */
export const storniere = (id: string) =>
  transaktion(async (q) => {
    await nacheinander(q);
    await q(`update bestellungen set status = 'storniert', storniert_am = now() where id = $1 and status <> 'storniert'`, [
      id,
    ]);
    await q(`delete from plaetze where bestellung_id = $1`, [id]);
  });

/** Zeigt den Namen öffentlich auf dem Platz an oder blendet ihn aus. */
export const zeigeName = (id: string, sichtbar: boolean) =>
  abfrage(`update bestellungen set anzeigename = case when $2 then left(firma, 60) else '' end where id = $1`, [id, sichtbar]);

/** Ändert Angaben und Felder einer Patenschaft. Die Summe folgt der Anzahl der Felder. */
export async function aendere(id: string, daten: Kundendaten, felder: number[]) {
  return transaktion(async (q) => {
    await nacheinander(q);
    const [vorher] = await q<Bestellung>(`select * from bestellungen where id = $1 and status <> 'storniert'`, [id]);
    if (!vorher) throw new BuchungsFehler('Diese Patenschaft gibt es nicht mehr. Bitte laden Sie die Seite neu.');
    const vergeben = await q<{ feld: number }>(
      `select feld from plaetze
        where feld = any($1::int[]) and bestellung_id is distinct from $2 and (bestellung_id is not null or reserviert_bis > now())`,
      [felder, id],
    );
    if (vergeben.length) {
      throw new BuchungsFehler(`Nicht mehr frei: ${beschreibe(vergeben.map((z) => z.feld)).join(', ')}`);
    }
    await q(`delete from plaetze where bestellung_id = $1 or feld = any($2::int[])`, [id, felder]);
    await q(
      `insert into plaetze (feld, sitzung, ip_hash, bestellung_id) select f, 'verein', '', $1 from unnest($2::int[]) as f`,
      [id, felder],
    );
    const d = daten;
    const [nachher] = await q<Bestellung>(
      `update bestellungen
          set firma = $2, ansprechpartner = $3, strasse = $4, plz = $5, ort = $6, email = $7, telefon = $8,
              anzeigename = $9, nachricht = $10, felder = $11::int[], summe_cent = preis_cent * cardinality($11::int[])
        where id = $1 returning *`,
      [id, d.firma, d.ansprechpartner, d.strasse, d.plz, d.ort, d.email, d.telefon, d.anzeigename, d.nachricht, felder],
    );
    return { nachher, summeGeaendert: nachher.summe_cent !== vorher.summe_cent };
  });
}

/**
 * Trägt Patenschaften ein, die nicht über die Seite bestellt wurden. Alles oder nichts.
 * Ohne Freigabe bleibt der Name nur in der Verwaltung sichtbar.
 */
export async function trageEin(eintraege: { name: string; felder: number[] }[], bezahlt: boolean, sichtbar: boolean) {
  return transaktion(async (q) => {
    await nacheinander(q);
    const alle = eintraege.flatMap((e) => e.felder);
    const doppelt = alle.filter((feld, i) => alle.indexOf(feld) !== i);
    if (doppelt.length) throw new BuchungsFehler(`Doppelt in der Liste: ${beschreibe(new Set(doppelt)).join(', ')}`);
    const vergeben = await q<{ feld: number }>(
      `select feld from plaetze where feld = any($1::int[]) and (bestellung_id is not null or reserviert_bis > now())`,
      [alle],
    );
    if (vergeben.length) {
      throw new BuchungsFehler(`Nicht mehr frei: ${beschreibe(vergeben.map((z) => z.feld)).join(', ')}`);
    }
    await q(`delete from plaetze where feld = any($1::int[])`, [alle]);
    for (const { name, felder } of eintraege) {
      const [{ id }] = await q<{ id: string }>(
        `insert into bestellungen
           (firma, ansprechpartner, strasse, plz, ort, email, anzeigename, nachricht, felder, preis_cent, summe_cent, status, bezahlt_am)
         values ($1, '', '', '', '', '', case when $2 then left($1, 60) else '' end, 'Vom Verein eingetragen',
                 $3::int[], $4, $5, $6, case when $6 = 'bezahlt' then now() end)
         returning id`,
        [name, sichtbar, felder, PREIS_CENT, PREIS_CENT * felder.length, bezahlt ? 'bezahlt' : 'offen'],
      );
      await q(
        `insert into plaetze (feld, sitzung, ip_hash, bestellung_id) select f, 'verein', '', $1 from unnest($2::int[]) as f`,
        [id, felder],
      );
    }
    return alle.length;
  });
}

export const loescheStornierte = (id: string) =>
  abfrage(`delete from bestellungen where id = $1 and status = 'storniert'`, [id]);
