"use client";

import { useEffect, useRef } from "react";
import { useTranslations, useLocale } from "next-intl";
import { MISSIONS, type MissionIntent } from "@/lib/config/missions";
import LanguageSwitcher from "@/components/ui/LanguageSwitcher";

interface FirstRunMissionProps {
  isOpen: boolean;
  onSelectIntent: (intent: MissionIntent) => void;
  onSkip: () => void;
  showOnStartup: boolean;
  onShowOnStartupChange: (value: boolean) => void;
}

/**
 * Replaces the old OnboardingOverlay 3-step tour.
 * Shows 4 intent cards on a blurred overlay — user picks what they want to explore.
 * Selecting a card transitions to "mission-active" and injects preset state.
 */
export default function FirstRunMission({
  isOpen,
  onSelectIntent,
  onSkip,
  showOnStartup,
  onShowOnStartupChange,
}: FirstRunMissionProps) {
  const t = useTranslations("FirstRunMission");
  const locale = useLocale();
  const isRtl = locale === "ar";

  const panelRef = useRef<HTMLDivElement>(null);
  const skipRef = useRef(onSkip);
  useEffect(() => {
    skipRef.current = onSkip;
  });

  // It covers the page, so the keyboard belongs in it: focus starts here, Tab
  // stays here and Escape skips.
  useEffect(() => {
    if (!isOpen) return;
    const panel = panelRef.current;
    const before = document.activeElement as HTMLElement | null;
    panel?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        skipRef.current();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const stops = Array.from(panel.querySelectorAll<HTMLElement>("button, input, a[href]"));
      const at = stops.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey ? at <= 0 : at === stops.length - 1) {
        event.preventDefault();
        stops[event.shiftKey ? stops.length - 1 : 0]?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      before?.focus?.();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="first-run-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
      dir={isRtl ? "rtl" : "ltr"}
    >
      <div className="first-run-panel" ref={panelRef} tabIndex={-1}>
        <div className="first-run-head">
          <div className="first-run-head-row">
            <h2>{t("title")}</h2>
            <div className="first-run-head-actions">
              <LanguageSwitcher />
              <button
                type="button"
                className="first-run-close"
                onClick={onSkip}
                aria-label={t("skip")}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>
          <p>{t("subtitle")}</p>
        </div>

        <div className="first-run-grid">
          {MISSIONS.map((mission) => (
            <button
              key={mission.intent}
              type="button"
              className="first-run-card"
              onClick={() => onSelectIntent(mission.intent)}
            >
              <h3>{t(mission.titleKey)}</h3>
              <p>{t(mission.descriptionKey)}</p>
            </button>
          ))}
        </div>

        <div className="first-run-footer">
          <label className="first-run-startup">
            <input
              type="checkbox"
              checked={showOnStartup}
              onChange={(e) => onShowOnStartupChange(e.target.checked)}
            />
            <span>{t("showOnStartup")}</span>
          </label>

          <button type="button" className="first-run-skip" onClick={onSkip}>
            {t("skip")}
          </button>
        </div>
      </div>

      <style jsx>{`
        .first-run-overlay {
          position: fixed;
          inset: 0;
          z-index: 120;
          display: grid;
          place-items: center;
          padding: 18px;
          background: color-mix(in srgb, var(--bg-0) 70%, transparent);
          backdrop-filter: blur(8px);
        }

        .first-run-panel {
          width: min(720px, 100%);
          border-radius: 18px;
          border: 1px solid var(--line);
          background: color-mix(in srgb, var(--bg-0), white 10%);
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
          padding: 24px;
          position: relative;
          display: grid;
          gap: 18px;
          outline: none;
        }

        .first-run-head-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }

        .first-run-close {
          width: 30px;
          height: 30px;
          border-radius: 50%;
          border: 1px solid var(--line);
          background: transparent;
          color: var(--ink-muted);
          cursor: pointer;
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }

        .first-run-close:hover {
          color: var(--ink);
          border-color: var(--accent);
        }

        .first-run-head-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .first-run-head h2 {
          margin: 0;
          font-size: 1.35rem;
          font-family: var(--font-display, serif);
        }

        .first-run-head p {
          margin: 8px 0 0;
          color: var(--ink-secondary);
          font-size: 0.92rem;
        }

        .first-run-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 14px;
        }

        @media (max-width: 520px) {
          .first-run-grid {
            grid-template-columns: 1fr;
          }
        }

        .first-run-card {
          position: relative;
          overflow: hidden;
          border: 1px solid var(--line);
          border-radius: var(--radius-md);
          padding: 16px;
          background: var(--bg-2);
          cursor: pointer;
          text-align: start;
          transition: transform 0.15s, border-color 0.15s;
        }

        /* Accent bar down the left edge, colored per intent */
        .first-run-card::before {
          content: "";
          position: absolute;
          left: 0;
          top: 0;
          width: 3px;
          height: 100%;
          opacity: 0.85;
          background: var(--line);
        }

        .first-run-grid :global(.first-run-card:nth-child(1))::before {
          background: #e8924a;
        }

        .first-run-grid :global(.first-run-card:nth-child(2))::before {
          background: #8e84cc;
        }

        .first-run-grid :global(.first-run-card:nth-child(3))::before {
          background: #dd6a47;
        }

        .first-run-grid :global(.first-run-card:nth-child(4))::before {
          background: #56a697;
        }

        .first-run-card:hover {
          transform: translateY(-1px);
          border-color: color-mix(in srgb, var(--accent) 40%, var(--line));
        }

        .first-run-card:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 2px;
        }

        .first-run-card h3 {
          margin: 0;
          font-family: var(--font-sans);
          font-size: 15px;
          font-weight: 500;
          color: var(--ink);
        }

        .first-run-card p {
          margin: 8px 0 0;
          font-size: 0.82rem;
          line-height: 1.45;
          color: var(--ink-secondary);
        }

        .first-run-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .first-run-startup {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          color: var(--ink-secondary);
          font-size: 0.82rem;
          cursor: pointer;
        }

        .first-run-skip {
          border-radius: 10px;
          border: 1px solid var(--line);
          padding: 8px 14px;
          background: transparent;
          color: var(--ink-secondary);
          font-family: inherit;
          font-size: 0.8rem;
          font-weight: 600;
          cursor: pointer;
        }

        .first-run-skip:hover {
          border-color: var(--accent);
          color: var(--ink);
        }

        :global([data-theme="dark"]) .first-run-panel {
          background: rgba(12, 14, 22, 0.95);
          box-shadow: 0 24px 60px rgba(0, 0, 0, 0.6);
        }
      `}</style>
    </div>
  );
}
