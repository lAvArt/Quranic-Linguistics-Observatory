import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { Amiri, Fraunces, IBM_Plex_Sans_Arabic, Space_Grotesk } from "next/font/google";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import {
  THEME_COOKIE_NAME,
  THEME_BOOTSTRAP_SOURCE,
  buildThemeDocumentState,
  getThemeBootstrapConfig,
  parseThemePreferenceCookie,
  serializeThemeBootstrapConfig,
} from "@/lib/theme/themePreferences";
import StyledJsxRegistry from "@/lib/StyledJsxRegistry";
import "./[locale]/globals.css";
import "@/styles/chrome.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const amiri = Amiri({
  subsets: ["arabic", "latin"],
  weight: ["400", "700"],
  variable: "--font-arabic",
  display: "swap",
});

// The interface's Arabic. Space Grotesk has none, so labels fell back to
// whatever the device had. Amiri stays for the text of the Quran.
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600"],
  variable: "--font-ui-arabic",
  display: "swap",
  preload: false,
});

export async function generateViewport(): Promise<Viewport> {
  // themeColor must match the shell background the user actually gets
  // (cookie-driven data-theme, dark by default) — a static value painted
  // the browser/PWA chrome the old slate blue regardless of theme.
  const cookieStore = await cookies();
  const { theme } = parseThemePreferenceCookie(
    cookieStore.get(THEME_COOKIE_NAME)?.value
  );

  return {
    width: "device-width",
    initialScale: 1,
    // Let the app draw into the safe-area insets on notched/rounded-corner
    // phones — the CSS already reads env(safe-area-inset-*) in several
    // places (e.g. the footer), which otherwise no-ops without this.
    viewportFit: "cover",
    themeColor: theme === "light" ? "#f7f3ea" : "#0e161a",
  };
}

export const metadata: Metadata = {
  metadataBase: new URL("https://quranobservatory.org"),
};

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await cookies();
  const themeDocumentState = buildThemeDocumentState(
    parseThemePreferenceCookie(cookieStore.get(THEME_COOKIE_NAME)?.value)
  );
  const themeBootstrapConfig = serializeThemeBootstrapConfig(getThemeBootstrapConfig());
  // Above the [locale] segment getLocale() reads the middleware's
  // X-NEXT-INTL-LOCALE header, so /ar no longer ships <html lang="en"> to
  // crawlers. "pseudo" is a QA locale, not a BCP-47 tag — declare it as "en".
  // dir stays on .locale-shell: flipping it here would move the page scrollbar
  // and re-scope every [dir="rtl"] descendant selector to body-level portals.
  const locale = await getLocale();
  const lang = locale === "pseudo" ? "en" : locale;

  return (
    <html
      lang={lang}
      className={`${spaceGrotesk.variable} ${fraunces.variable} ${amiri.variable} ${plexArabic.variable}`}
      data-theme={themeDocumentState.theme}
      data-color-theme={themeDocumentState.colorThemeId}
      style={themeDocumentState.style as CSSProperties}
      suppressHydrationWarning
    >
      <head>
        <script
          id="theme-bootstrap-config"
          type="application/json"
          dangerouslySetInnerHTML={{ __html: themeBootstrapConfig }}
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SOURCE }} />
      </head>
      <body className="body-root">
        <StyledJsxRegistry>{children}</StyledJsxRegistry>
      </body>
    </html>
  );
}
