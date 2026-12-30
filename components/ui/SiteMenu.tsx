"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/routing";
import { usePwaInstall } from "@/components/providers/PwaProvider";
import { AboutDialog } from "@/components/ui/AboutDialog";
import { AuthButton } from "@/components/ui/AuthButton";
import { FeedbackDialog } from "@/components/ui/FeedbackDialog";
import Icon from "@/components/ui/Icon";

interface SiteMenuProps {
  onOpenSettings?: () => void;
  onOpen?: () => void;
}

/** Phones: the account and everything the tab bar has no room for. */
export default function SiteMenu({ onOpenSettings, onOpen }: SiteMenuProps) {
  const t = useTranslations("MobileNavMenu");
  const tTabs = useTranslations("SiteTabs");
  const tFooter = useTranslations("Footer");
  const tSettings = useTranslations("DisplaySettings");
  const pathname = usePathname();
  const { canInstall, isInstalled, promptInstall } = usePwaInstall();
  const [isOpen, setIsOpen] = useState(false);
  const [dialog, setDialog] = useState<"about" | "feedback" | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setIsOpen(false), [pathname]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    // preventDefault marks the key as spent, so it does not also clear a selection.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  const choose = (action: () => void) => () => {
    setIsOpen(false);
    action();
  };

  return (
    <div className="site-menu mobile-only" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="ui-icon-btn"
        data-testid="mobile-nav-menu-trigger"
        aria-label={t("label")}
        aria-expanded={isOpen}
        onClick={() => {
          if (!isOpen) onOpen?.();
          setIsOpen(!isOpen);
        }}
      >
        <Icon name={isOpen ? "close" : "menu"} size={22} />
      </button>

      {isOpen && (
        <div className="site-menu-panel" data-testid="mobile-nav-menu-dropdown">
          <div className="site-menu-account">
            <AuthButton />
          </div>
          <Link href="/quiz" className="site-menu-item">
            <Icon name="quiz" />
            {tTabs("quiz")}
          </Link>
          {onOpenSettings && (
            <button type="button" className="site-menu-item" onClick={choose(onOpenSettings)}>
              <Icon name="settings" />
              {tSettings("button")}
            </button>
          )}
          {canInstall && !isInstalled && (
            <button type="button" className="site-menu-item" onClick={choose(() => void promptInstall())}>
              <Icon name="install" />
              {tFooter("installApp")}
            </button>
          )}
          <button type="button" className="site-menu-item" onClick={choose(() => setDialog("feedback"))}>
            <Icon name="feedback" />
            {tFooter("feedback")}
          </button>
          <button type="button" className="site-menu-item" onClick={choose(() => setDialog("about"))}>
            <Icon name="details" />
            {tFooter("about")}
          </button>
          <a className="site-menu-credit" href="https://corpus.quran.com/" target="_blank" rel="noopener noreferrer" title={tFooter("creditTitle")}>
            {tFooter("credit")}
          </a>
        </div>
      )}

      <AboutDialog isOpen={dialog === "about"} onClose={() => setDialog(null)} />
      <FeedbackDialog isOpen={dialog === "feedback"} onClose={() => setDialog(null)} />
    </div>
  );
}
