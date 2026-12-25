"use client";

import { useTranslations } from "next-intl";
import SiteNavLinks from "@/components/shell/SiteNavLinks";

/**
 * Desktop: the same places the phone's tab bar has. `inDock` is the
 * observatory's, where the rail is the spine of the dock and has no box of its
 * own.
 */
export default function JourneyRail({ inDock = false }: { inDock?: boolean }) {
  const t = useTranslations("JourneyRail");
  return (
    <nav className={`journey-rail desktop-only ${inDock ? "in-dock" : ""}`} aria-label={t("label")} data-testid="app-mode-nav">
      <SiteNavLinks variant="rail" />
    </nav>
  );
}
