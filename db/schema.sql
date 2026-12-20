-- Kann beliebig oft ausgeführt werden, vorhandene Daten bleiben erhalten.

create table if not exists bestellungen (
  id              uuid primary key default gen_random_uuid(),
  nr              integer generated always as identity unique,
  status          text not null default 'offen' check (status in ('offen', 'bezahlt', 'storniert')),
  firma           text not null,
  ansprechpartner text not null,
  strasse         text not null,
  plz             text not null,
  ort             text not null,
  email           text not null,
  telefon         text not null default '',
  anzeigename     text not null default '',
  nachricht       text not null default '',
  felder          integer[] not null,
  preis_cent      integer not null,
  summe_cent      integer not null,
  erstellt        timestamptz not null default now(),
  bezahlt_am      timestamptz,
  storniert_am    timestamptz
);

-- Eine Zeile je vergebenem oder gerade ausgewähltem Quadratmeter.
-- Der Primärschlüssel verhindert, dass ein Feld zweimal vergeben wird.
create table if not exists plaetze (
  feld            integer primary key,
  sitzung         text not null,
  ip_hash         text not null,
  reserviert_bis  timestamptz,
  bestellung_id   uuid references bestellungen (id) on delete cascade,
  check (bestellung_id is not null or reserviert_bis is not null)
);

create index if not exists plaetze_sitzung on plaetze (sitzung);
create index if not exists plaetze_bestellung on plaetze (bestellung_id);

create table if not exists ratenlimit (
  schluessel text not null,
  fenster    bigint not null,
  anzahl     integer not null default 1,
  primary key (schluessel, fenster)
);

-- Falls die Datenbank bei Supabase liegt: ohne Policies ist der Zugriff
-- über die öffentliche API gesperrt. Der Server greift direkt zu.
alter table bestellungen enable row level security;
alter table plaetze enable row level security;
alter table ratenlimit enable row level security;
