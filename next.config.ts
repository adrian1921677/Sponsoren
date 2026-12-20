import type { NextConfig } from 'next';
import { VEREIN } from './src/verein.ts';

const config: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  devIndicators: { position: 'top-left' },
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  outputFileTracingExcludes: { '*': ['node_modules/@electric-sql/**'] },
  turbopack: { root: import.meta.dirname },
  // Die Rechtstexte stehen auf der Vereinsseite
  async redirects() {
    return [
      { source: '/impressum', destination: VEREIN.impressum, permanent: false },
      { source: '/datenschutz', destination: VEREIN.datenschutz, permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Einbettung nur auf der eigenen Vereinsseite erlauben
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self' https://vflgennebreck.de https://*.vflgennebreck.de",
          },
        ],
      },
      {
        source: '/verwaltung/:pfad*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ];
  },
};

export default config;
