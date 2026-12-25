import { defineRouting } from 'next-intl/routing';
import { createNavigation } from 'next-intl/navigation';

type AppLocale = 'ar' | 'en' | 'pseudo';

// The pseudo-localised build is a QA aid. In production it answered 200 to
// anyone and was advertised to crawlers, so there it is simply not a locale.
const locales: readonly AppLocale[] =
    process.env.NODE_ENV === 'production' ? ['ar', 'en'] : ['ar', 'en', 'pseudo'];

export const routing = defineRouting({
    // A list of all locales that are supported
    locales,

    // Used when no locale matches
    defaultLocale: 'ar',

    // proxy.ts picks the language (see lib/i18n/negotiateLocale.ts) and only
    // the language switcher records one. next-intl's own cookie is written on
    // every visit, so it cannot tell a shared link from a decision.
    localeCookie: false,
    localeDetection: false,

    // The hreflang set lives in the page metadata and the sitemap. The Link
    // header next-intl adds disagreed with both about x-default.
    alternateLinks: false
});

// Lightweight wrappers around Next.js' navigation APIs
// that will consider the routing configuration
export const { Link, redirect, usePathname, useRouter } =
    createNavigation(routing);
