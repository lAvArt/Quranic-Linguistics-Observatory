import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import messages from "@/messages/en.json";

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/lib/context/AuthContext", () => ({ useAuth: () => ({ user: auth.user, loading: false }) }));
vi.mock("@/i18n/routing", () => ({ Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { SuggestCorrection } from "./SuggestCorrection";

const open = async (props: React.ComponentProps<typeof SuggestCorrection>["target"]) => {
    render(<NextIntlClientProvider locale="en" messages={messages}><SuggestCorrection target={props} /></NextIntlClientProvider>);
    await userEvent.click(screen.getByRole("button", { name: /Suggest a correction/ }));
};
const died = { recordId: "tk-2358", recordLabel: "سعيد بن المسيب", field: "died" as const, value: { year: 93 }, source: "mizan-v06-7054" };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); auth.user = null; });

describe("SuggestCorrection", () => {
    it("asks a visitor to sign in", async () => {
        await open(died);
        expect(screen.getByRole("dialog")).toHaveTextContent("Sign in to propose");
        expect(screen.queryByRole("button", { name: "Send proposal" })).toBeNull();
    });

    it("says what is missing, and sends nothing until it is there", async () => {
        auth.user = { id: "u" };
        const send = vi.fn(async () => new Response(JSON.stringify({ id: "1" }), { status: 201 }));
        vi.stubGlobal("fetch", send);
        await open(died);
        expect(screen.getByRole("dialog")).toHaveTextContent("93 AH");
        expect(screen.getByLabelText("Source")).toHaveValue("mizan");

        await userEvent.click(screen.getByRole("button", { name: "Send proposal" }));
        expect(screen.getByText("Enter a Hijri year between 1 and 1500.")).toBeInTheDocument();
        expect(screen.getByText("Quote the words this rests on.")).toBeInTheDocument();
        expect(send).not.toHaveBeenCalled();

        await userEvent.type(screen.getByLabelText("The right year (Hijri)"), "٩٤"); // Arabic digits
        await userEvent.type(screen.getByLabelText(/^Quote/), "مات سنة أربع وتسعين");
        await userEvent.click(screen.getByRole("button", { name: "Send proposal" }));
        await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("in the queue"));
        const [, init] = send.mock.calls[0] as unknown as [string, RequestInit];
        expect(JSON.parse(init.body as string)).toMatchObject({
            record_id: "tk-2358", field: "died", action: "change", current_value: { year: 93 }, proposed_value: { year: 94 }, source_key: "mizan",
        });
    });

    it("keeps what was typed when the service does not answer", async () => {
        auth.user = { id: "u" };
        vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
        await open(died);
        await userEvent.click(screen.getByRole("button", { name: "Does not belong here" }));
        await userEvent.type(screen.getByLabelText(/^Why/), "this year is his son's year");
        await userEvent.click(screen.getByRole("button", { name: "Send proposal" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was saved");
        expect(screen.getByLabelText(/^Why/)).toHaveValue("this year is his son's year");
    });

    it("offers all entries but the one the record is named after", async () => {
        auth.user = { id: "u" };
        await open({ recordId: "mizan-v01-1", recordLabel: "x", field: "person", value: { name: "x", entries: ["mizan-v01-1", "jarh-v01-2"] } });
        expect(screen.getAllByRole("checkbox")).toHaveLength(1);
        expect(screen.getByLabelText("jarh-v01-2")).toBeInTheDocument();
    });
});
