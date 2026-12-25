"use client";

import { useRef, type PointerEvent, type ReactNode, type RefObject } from "react";
import Icon from "@/components/ui/Icon";

interface SheetHeadProps {
  sheetRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  closeLabel: string;
  children?: ReactNode;
}

/**
 * The top of every phone sheet: a grip to pull down or tap, and a close
 * button, so leaving never depends on finding the control that opened it. The
 * sheet follows the finger, then either closes or springs back.
 */
export default function SheetHead({ sheetRef, onClose, closeLabel, children }: SheetHeadProps) {
  const dragRef = useRef<{ y0: number; dy: number } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragRef.current = { y0: event.clientY, dy: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    if (!drag || !sheet) return;
    drag.dy = Math.max(0, event.clientY - drag.y0);
    sheet.style.transition = "none";
    sheet.style.transform = `translateY(${drag.dy}px)`;
  };
  const release = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (sheetRef.current) {
      sheetRef.current.style.transition = "";
      sheetRef.current.style.transform = "";
    }
    return drag;
  };
  const onPointerUp = () => {
    const drag = release();
    // A tap or a real pull closes it; a small nudge springs back.
    if (drag && (drag.dy < 6 || drag.dy > 70)) onClose();
  };

  return (
    <div
      className="sheet-head mobile-only"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={release}
    >
      <span className="sheet-grip" aria-hidden="true" />
      <span className="sheet-title">{children}</span>
      <button
        type="button"
        className="ui-icon-btn sheet-close"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onClose}
        aria-label={closeLabel}
      >
        <Icon name="close" />
      </button>
    </div>
  );
}
