"use client";

import { createPortal } from "react-dom";
import { usePortalTarget } from "@/lib/hooks/usePortalTarget";

export interface VizHelpContent {
  title: string;
  description: string;
  sections: { label: string; text: string }[];
}

/**
 * What a view has to say about itself beyond the shared explainer, shown under
 * it on the Explain tab: the one place for help, opened by the title row's
 * question mark. It used to be a dialog of its own behind a second question
 * mark in each legend.
 */
export default function VizHelpNotes({ content }: { content: VizHelpContent }) {
  const target = usePortalTarget("viz-help-portal");
  if (!target) return null;
  return createPortal(
    <section className="viz-help-notes" aria-label={content.title}>
      <h4>{content.title}</h4>
      <p>{content.description}</p>
      <dl>
        {content.sections.map((section) => (
          <div key={section.label}>
            <dt>{section.label}</dt>
            <dd>{section.text}</dd>
          </div>
        ))}
      </dl>
    </section>,
    target
  );
}
