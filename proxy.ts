import { type NextRequest, NextResponse } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import {
  LOCALE_CHOICE_COOKIE,
  hasLocalePrefix,
  negotiateLocale,
  parseLocaleChoice,
} from "./lib/i18n/negotiateLocale";
import { createMiddlewareClient } from "./lib/supabase/middleware-client";
import { isSupabaseFetchError } from "./lib/supabase/errors";

const handleI18n = createIntlMiddleware(routing);

/**
 * Earlier releases stored a language guessed from the visitor's country here
 * for a year, in the same cookie a real choice went into. The two cannot be
 * told apart, so the value is dropped rather than carried over.
 */
const LEGACY_LOCALE_COOKIE = "NEXT_LOCALE";

function expireLegacyLocale(request: NextRequest, response: NextResponse): NextResponse {
  if (request.cookies.has(LEGACY_LOCALE_COOKIE)) {
    response.cookies.set(LEGACY_LOCALE_COOKIE, "", { path: "/", maxAge: 0, sameSite: "lax" });
  }
  return response;
}

export async function proxy(request: NextRequest) {
  // An address that names its language is never second-guessed. One that does
  // not is sent on before the session refresh below: the request that follows
  // the redirect refreshes it, so doing it here would only cost a round trip.
  const { pathname } = request.nextUrl;
  if (!hasLocalePrefix(pathname)) {
    const locale =
      parseLocaleChoice(request.cookies.get(LOCALE_CHOICE_COOKIE)?.value) ??
      negotiateLocale(request.headers.get("accept-language"), request.headers.get("x-vercel-ip-country"));
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
    const redirect = NextResponse.redirect(url, 307);
    // The answer differs per reader, so no shared cache may keep it. No locale
    // cookie either: a guess that is stored becomes indistinguishable from a
    // choice, and outlives the browser setting or the place it was guessed from.
    redirect.headers.set("Vary", "Accept-Language, Cookie");
    redirect.headers.set("Cache-Control", "private, no-store");
    return expireLegacyLocale(request, redirect);
  }

  const response = NextResponse.next({ request });
  const { supabase } = createMiddlewareClient(request, response);

  try {
    await supabase.auth.getUser();
  } catch (error) {
    if (!isSupabaseFetchError(error)) {
      throw error;
    }
    console.warn("[proxy] Supabase unavailable, continuing without session refresh");
  }

  const intlResponse = handleI18n(request);

  response.cookies.getAll().forEach((cookie) => {
    intlResponse.cookies.set(cookie);
  });

  return expireLegacyLocale(request, intlResponse);
}

export const config = {
  matcher: [
    // Keep locale handling off API routes, framework internals, embed routes,
    // and static public assets. NOTE: data files like the QAC morphology .txt
    // MUST be excluded here — otherwise the locale prefix (/en/data/…) 404s the
    // fetch and the corpus loses all roots/POS (no coloured bars / arcs).
    // auth/callback is the locale-LESS Supabase OAuth/email callback (a route
    // handler, not a page): localizing it 307'd /auth/callback?code=… to a
    // nonexistent /{locale}/auth/callback and dropped the one-time code —
    // Google sign-in could never complete.
    // sw.js: service workers hard-reject scripts served via redirect, so the
    // locale 307 (/sw.js → /{locale}/sw.js) broke PWA registration outright.
    "/((?!api|trpc|embed|data|auth/callback|sw\\.js|_next/static|_next/image|favicon.ico|manifest.webmanifest|robots.txt|sitemap.xml|opengraph-image|twitter-image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|txt|json|csv|bin|woff2?)$).*)",
  ],
};
