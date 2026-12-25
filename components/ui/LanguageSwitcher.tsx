"use client";

import { useTransition } from "react";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { LOCALE_CHOICE_COOKIE, LOCALE_CHOICE_MAX_AGE, type PublicLocale } from "@/lib/i18n/negotiateLocale";

/** Read back by proxy.ts for addresses that carry no language of their own. */
function rememberChoice(locale: PublicLocale) {
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie = `${LOCALE_CHOICE_COOKIE}=${locale}; path=/; max-age=${LOCALE_CHOICE_MAX_AGE}; samesite=lax${secure}`;
}

/** One button that names the other language, in that language. */
export default function LanguageSwitcher() {
    const other: PublicLocale = useLocale() === "ar" ? "en" : "ar";
    const router = useRouter();
    const pathname = usePathname();
    const [isPending, startTransition] = useTransition();

    const switchLanguage = () => {
        rememberChoice(other);
        // Keep where the reader is. The explore view lives on "/" plus its
        // query (?viz=…&surah=…&root=…), so switching with the bare pathname
        // dropped the query and landed on the home page. Read the query from
        // window.location, not useSearchParams: the shell and the viz modes
        // keep it current with history.replaceState.
        const { search, hash } = window.location;
        startTransition(() => {
            router.replace(`${pathname}${search}${hash}`, { locale: other });
        });
    };

    return (
        <button type="button" className="ui-text-btn site-language" lang={other} onClick={switchLanguage} disabled={isPending}>
            {other === "ar" ? "العربية" : "English"}
        </button>
    );
}
