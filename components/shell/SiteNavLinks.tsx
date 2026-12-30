"use client";

import { Suspense, useEffect, useState, type MouseEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/routing";
import Icon from "@/components/ui/Icon";
import { SITE_NAV, SITE_NAV_EVENT, siteNavAt, siteNavHref, type SiteNavId } from "@/lib/config/siteNav";
import { readLastPlaces, type LastPlaces } from "@/lib/hooks/useLastPlaces";

type Variant = "tabs" | "rail";

function Links({ variant, viz }: { variant: Variant; viz: string | null }) {
  const t = useTranslations("SiteTabs");
  const pathname = usePathname();
  const [places, setPlaces] = useState<LastPlaces>({});
  const current = siteNavAt(pathname, viz);

  // Read after mounting, and again on arriving anywhere: storage is not known
  // to the server, and the observatory writes to it as the reader moves.
  useEffect(() => setPlaces(readLastPlaces()), [pathname, viz]);

  const handleClick = (event: MouseEvent, id: SiteNavId) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    // Search stays in place only on a phone, where it has its own sheet.
    if (id === "search" && variant === "rail") return;
    const stays = !window.dispatchEvent(new CustomEvent(SITE_NAV_EVENT, { detail: id, cancelable: true }));
    if (stays) event.preventDefault();
  };

  return SITE_NAV.filter((item) => variant === "rail" || item.phone).map(({ id, icon }) => (
    <Link
      key={id}
      // The last read ayah may have moved on since this was drawn.
      href={siteNavHref(id, places)}
      className="site-tab"
      data-testid={variant === "tabs" ? `tab-${id}` : `app-mode-link-${id}`}
      data-active={current === id ? "true" : "false"}
      aria-current={current === id ? "page" : undefined}
      onPointerDown={() => setPlaces(readLastPlaces())}
      onClick={(event) => handleClick(event, id)}
    >
      <Icon name={icon} size={22} />
      <span>{t(id)}</span>
    </Link>
  ));
}

function LinksAtAddress({ variant }: { variant: Variant }) {
  return <Links variant={variant} viz={useSearchParams().get("viz")} />;
}

/** The site's destinations. Static pages render them before the query is known. */
export default function SiteNavLinks({ variant }: { variant: Variant }) {
  return (
    <Suspense fallback={<Links variant={variant} viz={null} />}>
      <LinksAtAddress variant={variant} />
    </Suspense>
  );
}
