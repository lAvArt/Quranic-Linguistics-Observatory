"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import Icon from "@/components/ui/Icon";
import type { Step } from "@/lib/thread/steps";

export interface ThreadStop {
  /** The view's name and what it was opened on. */
  label: string;
}

interface ThreadBarProps {
  stops: ThreadStop[];
  /** The stop on screen. */
  index: number;
  onGoTo: (index: number) => void;
  /** What the steps are about, in words; null when nothing is pressed. */
  thing: string | null;
  steps: Step[];
  /** `from`: where the pressed button is, for when the picture itself was not pressed. */
  onStep: (step: Step, from: { x: number; y: number }) => void;
}

/**
 * The thread: where the reader has been, and where the thing they pressed
 * can take them next. One line under the view's name, always there, so the
 * picture does not move when it fills.
 */
export default function ThreadBar({ stops, index, onGoTo, thing, steps, onStep }: ThreadBarProps) {
  const t = useTranslations("Thread");
  const here = useRef<HTMLLIElement>(null);
  // A long trail scrolls; the stop on screen stays in sight.
  useEffect(() => {
    here.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index, stops.length]);

  return (
    <div className="thread" data-testid="thread">
      {stops.length > 1 && (
        <nav className="thread-trail" aria-label={t("trail")}>
          <ol>
            {stops.map((stop, i) => (
              <li key={i} ref={i === index ? here : undefined}>
                {i > 0 && <Icon name="chevron" size={12} />}
                <button
                  type="button"
                  className="thread-stop"
                  data-testid={`thread-stop-${i}`}
                  aria-current={i === index ? "step" : undefined}
                  title={stop.label}
                  onClick={() => {
                    if (i !== index) onGoTo(i);
                  }}
                >
                  {stop.label}
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
      {thing && steps.length > 0 ? (
        <div className="thread-steps" role="group" aria-label={t("nextFor", { thing })}>
          <span className="thread-thing" data-testid="thread-thing">
            {thing}
          </span>
          {steps.map((step) => (
            <button key={step.id} type="button" className="thread-step" data-testid={`thread-step-${step.id}`} onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                onStep(step, { x: box.left + box.width / 2, y: box.top + box.height / 2 });
              }}>
              {t(`steps.${step.id}`)}
            </button>
          ))}
        </div>
      ) : (
        <p className="thread-hint">{t("hint")}</p>
      )}
    </div>
  );
}
