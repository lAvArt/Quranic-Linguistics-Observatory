"use client";

import { useVizControl } from "@/lib/hooks/VizControlContext";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import Icon from "@/components/ui/Icon";
import CommandBar from "@/components/search/CommandBar";
import type { CorpusToken } from "@/lib/schema/types";
import { createPortal } from "react-dom";
import type { SearchMatchType } from "@/lib/analytics/events";
import type { SearchResultItem } from "@/lib/search/searchTypes";

interface MobileSearchOverlayProps {
    tokens: CorpusToken[];
    onTokenSelect: (tokenId: string) => void;
    onTokenHover: (tokenId: string | null) => void;
    onRootSelect?: (root: string | null) => void;
    onSearchOpened?: () => void;
    onSearchQuerySubmitted?: (query: string) => void;
    onSearchResultSelected?: (matchType: SearchMatchType) => void;
    onResultNavigate?: (result: SearchResultItem) => void;
}

export default function MobileSearchOverlay({
    tokens,
    onTokenSelect,
    onTokenHover,
    onRootSelect,
    onSearchOpened,
    onSearchQuerySubmitted,
    onSearchResultSelected,
    onResultNavigate,
}: MobileSearchOverlayProps) {
    const { isMobileSearchOpen, setMobileSearchOpen } = useVizControl();
    const t = useTranslations("GlobalSearch");
    const locale = useLocale();
    const overlayRef = useRef<HTMLDivElement>(null);

    // Close on escape key
    useEffect(() => {
        if (!isMobileSearchOpen) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setMobileSearchOpen(false);
        };
        document.addEventListener("keydown", handleKey);
        return () => document.removeEventListener("keydown", handleKey);
    }, [isMobileSearchOpen, setMobileSearchOpen]);

    if (typeof document === "undefined") return null;

    return createPortal(
        <AnimatePresence>
            {isMobileSearchOpen && (
                <>
                    {/* Backdrop */}
                    <motion.div
                        className="mobile-search-backdrop"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        onClick={() => setMobileSearchOpen(false)}
                    />
                    {/* Search panel */}
                    <motion.div
                        ref={overlayRef}
                        className="mobile-search-overlay"
                        data-testid="mobile-search-overlay"
                        // In <body>, outside the wrapper that sets the direction.
                        dir={locale === "ar" ? "rtl" : "ltr"}
                        initial={{ opacity: 0, y: -20, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -20, scale: 0.95 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    >
                        <div className="mobile-search-header">
                            <div className="mobile-search-title-block">
                                <span className="mobile-search-kicker">{t("title")}</span>
                            </div>
                            <button
                                type="button"
                                className="ui-icon-btn"
                                data-testid="mobile-search-close"
                                onClick={() => setMobileSearchOpen(false)}
                                aria-label={t("close")}
                            >
                                <Icon name="close" />
                            </button>
                        </div>
                        <div className="mobile-search-content">
                            <CommandBar
                                tokens={tokens}
                                variant="overlay"
                                analyticsSurface="mobile"
                                onTokenSelect={(tokenId) => {
                                    setMobileSearchOpen(false);
                                    onTokenSelect(tokenId);
                                }}
                                onTokenHover={onTokenHover}
                                onRootSelect={onRootSelect}
                                onSearchOpened={onSearchOpened}
                                onSearchQuerySubmitted={onSearchQuerySubmitted}
                                onSearchResultSelected={onSearchResultSelected}
                                onLeave={() => setMobileSearchOpen(false)}
                                onResultNavigate={
                                    onResultNavigate
                                        ? (result) => {
                                            onResultNavigate(result);
                                            setMobileSearchOpen(false);
                                        }
                                        : undefined
                                }
                            />
                        </div>

                        <style jsx global>{`
                            .mobile-search-backdrop {
                                position: fixed;
                                top: 0;
                                left: 0;
                                right: 0;
                                bottom: var(--bottom-bar-h);
                                background: rgba(0, 0, 0, 0.4);
                                z-index: 1100;
                            }

                            .mobile-search-overlay {
                                position: fixed;
                                top: var(--header-clearance);
                                left: 8px;
                                right: 8px;
                                z-index: 1101;
                                background: var(--shell-panel);
                                border: 1px solid var(--line);
                                border-radius: 16px;
                                box-shadow: var(--shadow-2);
                                padding: 16px;
                                max-height: 60vh;
                                overflow: hidden;
                                display: flex;
                                flex-direction: column;
                            }

                            .mobile-search-header {
                                display: flex;
                                align-items: center;
                                justify-content: flex-end;
                                gap: 8px;
                                margin-bottom: 8px;
                            }

                            .mobile-search-title-block {
                                flex: 1;
                                min-width: 0;
                            }

                            .mobile-search-kicker {
                                display: inline-block;
                                font-size: 16px;
                                font-weight: 600;
                                color: var(--ink);
                            }

                            .mobile-search-content {
                                flex: 1;
                                min-height: 0;
                                overflow-y: auto;
                            }

                            .mobile-search-content .global-search {
                                max-width: 100%;
                            }

                            .mobile-search-content .search-input-wrapper {
                                width: auto !important;
                                height: auto !important;
                                padding: 10px 14px !important;
                                background: var(--bg-2) !important;
                                border-color: var(--line) !important;
                            }

                            .mobile-search-content .search-input {
                                display: block !important;
                                width: 100% !important;
                                opacity: 1 !important;
                                pointer-events: auto !important;
                                font-size: 1rem !important;
                            }

                            /* Override the GlobalSearch mobile :focus-within absolute positioning */
                            .mobile-search-content .search-input-wrapper:focus-within {
                                position: relative !important;
                                top: auto !important;
                                left: auto !important;
                                right: auto !important;
                                z-index: auto !important;
                            }

                            .mobile-search-content .search-clear {
                                display: block !important;
                            }

                            /* Absolute, as in the header, it hung outside this
                               panel, whose hidden overflow cut every result off. */
                            .mobile-search-content .search-overlay-container {
                                position: static !important;
                                width: auto !important;
                                transform: none !important;
                            }

                            .mobile-search-content .search-results-dropdown {
                                position: static !important;
                                max-height: none;
                                margin-top: 8px;
                                border-radius: 12px;
                            }
                        `}</style>
                    </motion.div>
                </>
            )}
        </AnimatePresence>,
        document.body
    );
}
