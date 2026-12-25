"use client";

import type { MouseEvent, ReactNode } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { AuthButton } from "@/components/ui/AuthButton";
import LanguageSwitcher from "@/components/ui/LanguageSwitcher";
import SiteMenu from "@/components/ui/SiteMenu";

interface SiteHeaderProps {
  /** The page's search, centred on the window. */
  children?: ReactNode;
  /** The landing page clears its search instead of going where it already is. */
  onBrandClick?: () => void;
  onOpenSettings?: () => void;
  onMenuOpen?: () => void;
}

/** The one header: who this is, the page's search, the language, the account. */
export default function SiteHeader({ children, onBrandClick, onOpenSettings, onMenuOpen }: SiteHeaderProps) {
  const t = useTranslations("Index");

  const handleBrandClick = (event: MouseEvent) => {
    if (!onBrandClick || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    onBrandClick();
  };

  return (
    <header className="site-header">
      <Link href="/" className="site-brand" data-tour-id="header-brand" aria-label={t("eyebrow")} onClick={handleBrandClick}>
        <span className="site-brand-mark">
          <Image src="/favicon.svg" alt="" width={22} height={22} />
        </span>
        <span className="site-brand-name">{t("eyebrow")}</span>
      </Link>

      {children}

      <div className="site-header-actions">
        <LanguageSwitcher />
        <div className="site-account desktop-only">
          <AuthButton />
        </div>
        <SiteMenu onOpenSettings={onOpenSettings} onOpen={onMenuOpen} />
      </div>
    </header>
  );
}
