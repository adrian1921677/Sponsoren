# Kunstrasenplatz Patenschaften VfL Gennebreck

Paten wählen auf einem 3D Modell des Spielfelds ihre Felder aus und bestellen sie. Die Einteilung entspricht dem Plan des Vereins: Spalten A bis T, Reihen 1 bis 31. Ausgewählte Felder sind für andere sofort grau und gesperrt.

## Stack

Next.js, React, TypeScript, Three.js, Postgres, Vercel. E-Mails laufen über Resend.

## Lokal starten

```
npm install
npm run dev
```

Ohne `DATABASE_URL` wird eine eingebaute Datenbank im Ordner `.lokale-db` benutzt. Für die Verwaltung eine Datei `.env.local` mit `ADMIN_PASSWORT` anlegen. Tests laufen mit `npm test`.

## Angaben des Vereins

Preis, Platzmaße und Reservierungszeit stehen in `src/verein.ts`. Impressum und Datenschutz leiten auf die Vereinsseite weiter.

## Deployment

1. Repository in Vercel importieren.
2. Unter Storage eine Neon Datenbank anlegen und mit dem Projekt verbinden.
3. Variablen aus `.env.example` eintragen.
4. Neu deployen. Die Tabellen werden beim Build angelegt.
5. Unter Domains die Subdomain eintragen und den angezeigten CNAME bei Jimdo setzen.

## Verwaltung

Unter `/verwaltung` sieht der Verein alle Patenschaften, trägt eigene ein, bearbeitet sie, markiert Zahlungen, gibt Namen frei, storniert und lädt eine CSV Datei.
