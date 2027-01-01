import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin(
  './i18n/request.ts'
);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  turbopack: {
    root: process.cwd(),
  },
  // The two corpus lookups read this file from disk (lib/corpus/corpusServer.ts).
  outputFileTracingIncludes: {
    "/api/corpus/*": ["./public/data/corpus.*.json"],
    // The invented test journeys (lib/rijal/access.ts). Without these a preview has the page but none of its data.
    "/api/rijal/journey/*": ["./tests/fixtures/rijal/journeys/*.json"],
    "/*/rijal/journey": ["./tests/fixtures/rijal/journeys/*.json"],
  },
  // Narrator data and book text without a settled licence sit here on some machines. A build must never carry it.
  outputFileTracingExcludes: {
    "/*": ["./data/rijal/**", "./.lexicon-cache/**"],
  },
  async redirects() {
    // One canonical host. The project answered on three (the legacy
    // quran.pluragate.org, the .com twin, and .org), each serving a full copy —
    // duplicate content for crawlers, and a different `location.origin` for
    // every visitor, which is what broke OAuth: Supabase only allow-lists
    // callbacks it has been told about. Everything funnels to www.…org.
    const canonical = "https://www.quranobservatory.org";
    const aliases = ["quran.pluragate.org", "quranobservatory.com", "www.quranobservatory.com"];
    const hosts = aliases.map((host) => ({
      source: "/:path*",
      has: [{ type: "host" as const, value: host }],
      destination: `${canonical}/:path*`,
      permanent: true,
    }));
    return [
      ...hosts,
      {
        // The gallery page of a view that no longer draws a syntax tree. The
        // view itself, now the words of an ayah, keeps its id. Temporary, not
        // permanent: browsers never forget a permanent redirect.
        source: "/:locale(ar|en)/viz/dependency-tree",
        destination: "/:locale?viz=dependency-tree&surah=1&ayah=1",
        permanent: false,
      },
      {
        // Root arcs was retired; the surah's roots took its place.
        source: "/:locale(ar|en)/viz/arc-flow",
        destination: "/:locale?viz=root-network&surah=2",
        permanent: false,
      },
      {
        source: "/embed/arc-flow",
        destination: "/embed/root-network",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        // Embed routes: allow framing from anywhere
        source: "/embed/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors *" },
        ],
      },
      {
        // All other routes: prevent framing
        source: "/((?!embed).*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      {
        // Rebuilt in place under the same names, so they must stay replaceable.
        source: "/data/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=604800" },
        ],
      },
      {
        // Named after its content, so it never changes. Must come after the
        // rule above: the last match wins.
        source: "/data/:name(corpus|parts|topics).:hash([0-9a-f]{10}).json",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
