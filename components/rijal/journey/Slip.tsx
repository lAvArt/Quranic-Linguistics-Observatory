"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A sheet of paper laid over the map. The browser keeps the focus in it and gives it back. */
export default function Slip({ label, className = "", onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const inside = useRef<HTMLDivElement>(null);
  useEffect(() => { const node = dialog.current; node?.showModal(); inside.current?.focus({ preventScroll: true }); return () => node?.close(); }, []);
  return (
    <dialog className={`jr-slip ${className}`} ref={dialog} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="jr-slip-in" ref={inside} tabIndex={-1}>{children}</div>
    </dialog>
  );
}
