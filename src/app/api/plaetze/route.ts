import { ladeStand } from '../../../lib/buchung.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(await ladeStand(), {
    headers: {
      'Cache-Control': 'no-store',
      // Alle Besucher teilen sich für ein paar Sekunden dieselbe Antwort.
      'Vercel-CDN-Cache-Control': 's-maxage=4',
    },
  });
}
