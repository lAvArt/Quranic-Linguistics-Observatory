import { useTranslations } from "next-intl";
import SiteNavLinks from "@/components/shell/SiteNavLinks";

/** Phones: the site's four places, on every page. */
export default function BottomTabBar() {
  const t = useTranslations("SiteTabs");
  return (
    <nav className="bottom-tab-bar mobile-only" aria-label={t("label")} data-testid="bottom-tab-bar">
      <SiteNavLinks variant="tabs" />
    </nav>
  );
}
