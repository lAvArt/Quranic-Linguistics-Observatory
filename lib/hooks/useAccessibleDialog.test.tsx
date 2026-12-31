import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useAccessibleDialog } from "./useAccessibleDialog";

function Dialog({ onClose }: { onClose: () => void }) {
    const { dialogRef } = useAccessibleDialog(true, onClose);
    return <div ref={dialogRef} role="dialog" tabIndex={-1}><input aria-label="field" /></div>;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const wait = () => act(() => { vi.advanceTimersByTime(100); });

describe("useAccessibleDialog", () => {
    it("takes the focus when it opens", () => {
        render(<Dialog onClose={() => {}} />);
        wait();
        expect(screen.getByRole("dialog")).toHaveFocus();
    });

    it("leaves the focus in a field the user has already reached", () => {
        render(<Dialog onClose={() => {}} />);
        screen.getByLabelText("field").focus();
        wait();
        expect(screen.getByLabelText("field")).toHaveFocus();
    });

    it("keeps the focus when the close function changes, and calls the newest one", () => {
        const first = vi.fn(), second = vi.fn();
        const { rerender } = render(<Dialog onClose={first} />);
        wait();
        screen.getByLabelText("field").focus();
        rerender(<Dialog onClose={second} />);
        wait();
        expect(screen.getByLabelText("field")).toHaveFocus();
        fireEvent.keyDown(document, { key: "Escape" });
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledOnce();
    });
});
