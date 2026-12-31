import { expect, test, type Page } from "@playwright/test";

/**
 * The correction screens with the API answered here: the rules behind it are tested
 * against a real Postgres in lib/corrections/database.test.ts and
 * app/api/corrections/routes.test.ts.
 */
const base = {
    dataset: "rijal.people", record_id: "tk-2358", record_label: "سعيد بن المسيب بن حزن القرشي", field: "died", fact_id: "c64e26cbc2de8ba2", action: "change",
    current_value: { year: 93 }, proposed_value: { year: 94 }, source_key: "siyar", source_title: "", volume: "4", page: "245",
    quote: "مات سعيد بن المسيب سنة أربع وتسعين", reason: "", status: "open", check_result: "found", check_detail: { volume: "4", page: "246", in_entry: true },
    released_in: null, created_at: "2026-12-29T10:00:00Z",
};
const queueRow = { ...base, own: false, author_trust: 0.43, my_vote: null, votes_for: 2, votes_against: 0, vote_weight: 1.2, decision_note: null, decided_by: null, decided_at: null, total: 3 };
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

async function signIn(page: Page, theme = "dark") {
    await page.addInitScript((mode) => {
        localStorage.setItem("qcv-dev-auth-user", JSON.stringify({ id: "u1", email: "reader@example.com", user_metadata: {} }));
        localStorage.setItem("quran-corpus-viz-state", JSON.stringify({ theme: mode }));
    }, theme);
}

async function fakeApi(page: Page, maintainer: boolean) {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    let queue = [
        { ...queueRow, id: id(1) },
        { ...queueRow, id: id(2), field: "teacher", action: "remove", current_value: { name: "بكر المزني", id: "tk-747" }, proposed_value: null, quote: "", reason: "مات بكر قبل أن يولد بعشرين سنة", check_result: "no_quote", check_detail: {}, author_trust: 0.2, votes_for: 0 },
        { ...queueRow, id: id(3), field: "place", action: "add", current_value: null, proposed_value: { place: "البصرة", rel: "visited" }, check_result: "not_found", check_detail: { stale: true }, author_trust: 0.2, votes_for: 0, votes_against: 1 },
    ];
    await page.route("**/api/corrections**", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.method() === "POST") {
            const body = request.postDataJSON();
            sent.push({ url: url.pathname, body });
            if (url.pathname.endsWith("/corrections")) return route.fulfill({ status: 201, json: { id: id(9) } });
            queue = queue.filter((q) => !url.pathname.endsWith(q.id));
            return route.fulfill({ json: { result: body.decision ?? body.op } });
        }
        if (url.pathname.endsWith("/queue")) {
            const cases = [{ ...queueRow, id: id(5), action: "flag", field: "person", current_value: { name: "?", entries: ["jarh-v04-262", "kabir-v03-1698"] }, proposed_value: null, quote: "", reason: "two men in one: the entry runs on into the next one", author_trust: null, total: 1 }];
            const items = url.searchParams.get("origin") === "review" ? cases : url.searchParams.get("status") === "open" ? queue : [];
            return route.fulfill({ json: { items, total: items.length, pageSize: 25 } });
        }
        return route.fulfill({
            json: {
                me: { may_submit: true, maintainer, reviewer: maintainer, trust: 0.33 },
                proposals: [
                    { ...base, id: id(6), decision: null },
                    { ...base, id: id(7), status: "rejected", check_result: "not_found", check_detail: {}, decision: { decision: "rejected", note: "هذه سنة وفاة ابنه", decided_at: "2026-12-29T11:00:00Z" } },
                ],
            },
        });
    });
    return sent;
}

const form = (query: Record<string, string>) => `corrections?${new URLSearchParams(query)}`;

test("a visitor is asked to sign in", async ({ page }) => {
    await page.goto("/en/corrections");
    await expect(page.getByText("Sign in to propose a correction")).toBeVisible();
    await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
});

test("a correction is checked, sent and listed", async ({ page }) => {
    await signIn(page);
    const sent = await fakeApi(page, false);
    await page.goto(`/en/${form({ person: "tk-2358", label: base.record_label, field: "died", value: '{"year":93}', src: "siyar-v04-88" })}`);
    await expect(page.getByText("93 AH")).toBeVisible();
    await page.getByRole("button", { name: "Send proposal" }).click();
    await expect(page.getByText("Quote the words this rests on.")).toBeVisible();
    await page.getByLabel("The right year (Hijri)").fill("94");
    await page.getByLabel("Page", { exact: true }).fill("245");
    await page.getByRole("textbox", { name: /^Quote/ }).fill(base.quote);
    await page.getByRole("button", { name: "Send proposal" }).click();
    await expect(page.getByText("Your proposal is in the queue")).toBeVisible();
    expect(sent[0].body).toMatchObject({ proposed_value: { year: 94 }, source_key: "siyar" });
    await expect(page.getByText("هذه سنة وفاة ابنه")).toBeVisible();
    await expect(page.getByRole("button", { name: "Queue" })).toHaveCount(0);
});

test("a maintainer decides, and turns a doubtful case into a correction", async ({ page }) => {
    await signIn(page);
    const sent = await fakeApi(page, true);
    await page.goto("/en/corrections");
    await page.getByRole("button", { name: "Queue" }).click();
    const cards = page.locator(".corr-card");
    await expect(cards).toHaveCount(3);
    await cards.first().getByRole("button", { name: "Accept" }).click();
    await expect(cards).toHaveCount(2);
    expect(sent[0]).toEqual({ url: `/api/corrections/${id(1)}`, body: { op: "decide", decision: "accepted", note: "" } });

    await page.getByRole("button", { name: "Doubtful cases" }).click();
    await page.getByRole("button", { name: "Write a correction" }).click();
    await expect(page.getByRole("checkbox")).toHaveCount(2);
});

for (const locale of ["en", "ar"]) {
    test(`nothing overflows in ${locale}`, async ({ page }, info) => {
        await signIn(page, locale === "en" ? "light" : "dark");
        await fakeApi(page, true);
        const shot = async (name: string) => {
            expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
            if (process.env.CORR_SHOTS) await page.screenshot({ path: `${process.env.CORR_SHOTS}/${info.project.name}-${locale}-${name}.png`, fullPage: true });
        };
        await page.goto(`/${locale}/${form({ person: "tk-2358", label: base.record_label, field: "place", value: '{"place":"المدينة","rel":"lived"}', src: "siyar-v04-88" })}`);
        await expect(page.locator(".corr-form")).toBeVisible();
        await page.locator('.corr-form button[type="submit"]').click();
        // the themes colour every span: the message must still stand out from the text
        const colour = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).color);
        expect(await colour(".corr-error")).not.toBe(await colour(".corr-facts dd"));
        await shot("form");
        await page.locator(".corr-tabs button").nth(1).click();
        await expect(page.locator(".corr-card")).toHaveCount(2);
        await shot("mine");
        await page.locator(".corr-tabs button").nth(2).click();
        await expect(page.locator(".corr-card")).toHaveCount(3);
        await shot("queue");
    });
}
