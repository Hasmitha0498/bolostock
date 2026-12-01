import { expect, test } from "@playwright/test";
import { formatBookingDay } from "../../lib/format";
import { businessDayStart } from "../../lib/time";
import { balanceOf, confirm, simulate } from "./helpers";

test("E2E 1: golden transaction journey @mobile", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "Are we ready for tomorrow?" })).toBeVisible();
  await expect(page.getByText("Sample salon").filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByTestId("things-to-check")).toHaveText("4");
  await expect(page.getByTestId("money-watch")).toContainText("₹7,900 of product needs a look");
  await page.goto("/todo");
  await expect(page.getByTestId("card-missing-218")).toContainText("no products have been recorded");

  await page.goto("/entry");
  await expect(page.getByRole("heading", { name: "What happened with your stock?" })).toBeVisible();
  await expect(page.getByTestId("entry-balance-p_mocha53")).toHaveText("830 g");
  // With no keys, voice honestly says its key is not set, and an example fills in the typed form.
  await expect(page.getByRole("heading", { name: "Voice key not set" })).toBeVisible();
  await page.getByTestId("example-used").click();
  await expect(page.getByText("Filled in from the example. Change anything you like.")).toBeVisible();
  await page.getByRole("button", { name: "Check this entry" }).click();
  await page.waitForURL(/\/entry\/review\//);
  await expect(page.getByTestId("draft-cost")).toHaveText("₹414");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.waitForURL(/\/entry$/);

  await simulate(page, "consume-service-218");
  await expect(page.getByRole("heading", { name: "Is this correct?" })).toBeVisible();
  await expect(page.getByText("Development simulator (not live speech)")).toBeVisible();
  await expect(page.getByTestId("draft-cost")).toHaveText("₹414");
  // Nothing changes before confirmation.
  expect(await balanceOf(page.request, "p_mocha53")).toBe("830");

  await confirm(page);
  await expect(page.getByTestId("after-p_mocha53")).toHaveText("790 g");
  await expect(page.getByTestId("after-p_developer20")).toHaveText("2,940 ml");
  await expect(page.getByTestId("service-cost")).toHaveText("₹414");
  await expect(page.getByTestId("new-alert-p_mocha53")).toContainText("below its order level of 800 g");
  await expect(page.getByTestId("story-said")).toContainText("Priya used 40 g of Mocha 5.3 and 60 ml of Developer 20 vol for service 218.");
  await expect(page.getByTestId("cleared-missing-218")).toBeVisible();
  await expect(page.getByTestId("outlook-todo")).toHaveText("4");

  await page.getByRole("link", { name: "See updated dashboard" }).click();
  // Mocha now needs ordering and service 218 is no longer missing an entry.
  await expect(page.getByTestId("things-to-check")).toHaveText("4");
  await page.goto("/todo");
  await expect(page.getByTestId("card-order-p_mocha53")).toContainText("790 g left");
  await expect(page.getByTestId("card-missing-218")).toHaveCount(0);
  await page.goto("/activity");
  await expect(page.getByText("Priya used products for service 218")).toBeVisible();
});

test("E2E 2: correction and receipt", async ({ page }) => {
  await simulate(page, "consume-service-218");
  await confirm(page);

  // Correct developer from 60 to 50 ml from the saved entry.
  await page.getByRole("link", { name: "View entry" }).click();
  const developer = page.getByTestId("line-p_developer20");
  await developer.getByRole("button", { name: "Correct this amount" }).click();
  await developer.getByLabel(/Correct amount of Developer 20 vol/).fill("50");
  await developer.getByRole("button", { name: "Check correction" }).click();
  await page.waitForURL(/\/entry\/review\//);
  await expect(page.getByTestId("correction-cost")).toContainText("₹414");
  await expect(page.getByTestId("correction-cost")).toContainText("₹405");
  await confirm(page);
  await expect(page.getByTestId("after-p_developer20")).toHaveText("2,950 ml");
  await expect(page.getByTestId("service-cost")).toHaveText("₹405");

  // The original stays in history with the corrected value shown beside it.
  await page.goto("/activity");
  await page.getByText("Priya used products for service 218").click();
  await expect(page.getByTestId("current-p_developer20")).toHaveText("50 ml");
  await expect(page.getByTestId("line-p_developer20")).toContainText("60 ml → 50 ml");
  await expect(page.getByTestId("service-total")).toHaveText("₹405");

  // Receive two tubes of Mocha: 790 g + 200 g = 990 g and the alert clears.
  await simulate(page, "receive-two-tubes");
  await expect(page.getByTestId("conversion")).toHaveText("2 tubes × 100 g = 200 g");
  await confirm(page);
  await expect(page.getByTestId("after-p_mocha53")).toHaveText("990 g");
  await expect(page.getByTestId("resolved-alert-p_mocha53")).toBeVisible();
  await page.goto("/todo");
  await expect(page.getByTestId("card-order-p_mocha53")).toHaveCount(0);
});

test("E2E 3: safety and isolation", async ({ page, browser }) => {
  // An invalid draft can't be saved and changes nothing.
  await simulate(page, "edge-unsupported-unit");
  await expect(page.getByText(/measured in ml/)).toBeVisible();
  await expect(page.getByTestId("confirm-save")).toBeDisabled();
  expect(await balanceOf(page.request, "p_developer20")).toBe("3000");

  // A duplicate commit (retry or double click) never deducts twice.
  const prepared = await page.request.post("/api/drafts/validate", {
    data: { intent: "CONSUME", source: "MANUAL", lines: [{ productId: "p_mocha53", quantity: 40, unit: "g" }] },
  });
  const draftId = (await prepared.json()).data.draftId as string;
  const key = `e2e-${Date.now()}`;
  const [a, b] = await Promise.all([
    page.request.post("/api/transactions/commit", { data: { draftId, idempotencyKey: key } }),
    page.request.post("/api/transactions/commit", { data: { draftId, idempotencyKey: key } }),
  ]);
  const c = await page.request.post("/api/transactions/commit", { data: { draftId, idempotencyKey: `${key}-again` } });
  const ids = await Promise.all([a, b, c].map(async (r) => (await r.json()).data.transactionId));
  expect(new Set(ids).size).toBe(1);
  expect(await balanceOf(page.request, "p_mocha53")).toBe("790");

  // A second visitor gets their own salon.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto("/entry");
  await expect(otherPage.getByTestId("entry-balance-p_mocha53")).toHaveText("830 g");
  await simulate(otherPage, "waste-toner-spill");
  await confirm(otherPage);
  expect(await balanceOf(otherPage.request, "p_toner")).toBe("200");
  expect(await balanceOf(page.request, "p_toner")).toBe("250");

  // Reset affects only the current visitor.
  await page.goto("/demo");
  await page.getByRole("button", { name: "Reset demo" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Reset demo" }).click();
  await expect(page.getByTestId("things-to-check")).toHaveText("4");
  expect(await balanceOf(page.request, "p_mocha53")).toBe("830");
  expect(await balanceOf(otherPage.request, "p_toner")).toBe("200");
  await other.close();
});

test("Landing page explains BoloStock and leads into the salon demo @mobile", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Run your salon stock.");
  await expect(page.getByRole("heading", { name: "Busy salons lose track of shared stock." })).toBeAttached();
  await expect(page.getByRole("heading", { name: "No new tool to learn. Just talk." })).toBeAttached();
  const snapshot = page.getByTestId("landing-snapshot");
  await snapshot.scrollIntoViewIfNeeded();
  await expect(snapshot).toContainText("₹7,900");
  await expect(snapshot).toBeVisible();
  await page.getByTestId("hero-demo").click();
  await page.waitForURL(/\/demo$/);
  await expect(page.getByRole("heading", { name: "Are we ready for tomorrow?" })).toBeVisible();
});

test("Landing page: the product demo plays on click, the concept film stays secondary @mobile", async ({ page }) => {
  await page.goto("/");
  const demo = page.getByRole("heading", { name: "See BoloStock in action" });
  const story = page.getByRole("heading", { name: "Why we built BoloStock" });
  await expect(demo).toBeVisible();
  // The product demo comes before the concept film on the page.
  expect((await demo.boundingBox())!.y).toBeLessThan((await story.boundingBox())!.y);
  // Nothing heavy loads until the visitor asks: no <video> and no YouTube iframe yet.
  await expect(page.locator("video")).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);

  await page.getByTestId("product-demo-play").click();
  const player = page.getByTestId("product-demo-player");
  await expect(player).toHaveAttribute("src", "/media/bolostock-product-demo.mp4");
  await expect(player.locator("track[kind=captions]")).toHaveAttribute("src", "/media/bolostock-product-demo.vtt");
  const media = await page.request.get("/media/bolostock-product-demo.mp4", { headers: { Range: "bytes=0-1023" } });
  expect([200, 206]).toContain(media.status());

  await page.getByTestId("concept-film-play").click();
  await expect(page.getByTestId("concept-film-player")).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/c59tmuXOZ-Y/);
  await expect(page.getByRole("link", { name: /Open on YouTube/ })).toHaveAttribute("href", "https://youtu.be/c59tmuXOZ-Y");

  await page.getByTestId("see-it-demo").click();
  await page.waitForURL(/\/demo$/);
  // The submitted /demo link offers the same demo in place, without leaving or autoplaying.
  await expect(page.getByTestId("product-demo-player")).toHaveCount(0);
  await page.getByTestId("watch-demo").click();
  await expect(page.getByTestId("product-demo-player")).toHaveAttribute("src", "/media/bolostock-product-demo.mp4");
  await page.getByTestId("watch-demo").click();
  await expect(page.getByTestId("product-demo-player")).toHaveCount(0);
});

test("Readiness: one entry reveals tomorrow's shortage, a what-if, and a receipt fixes it @mobile", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("heading", { name: "Are we ready for tomorrow?" })).toBeVisible();
  await expect(page.getByTestId("readiness-status")).toHaveText("Looks covered");
  await expect(page.getByTestId("readiness-needed")).toHaveText("100 g");
  await expect(page.getByTestId("readiness-available")).toHaveText("120 g");

  await page.goto("/entry");
  await page.getByTestId("example-used-bleach").click();
  await page.getByRole("button", { name: "Check this entry" }).click();
  await page.waitForURL(/entry\/review/);
  await page.getByTestId("confirm-save").click();
  await expect(page.getByTestId("after-p_bleach")).toHaveText("80 g");
  await expect(page.getByTestId("readiness-changed-readiness-p_bleach")).toContainText("about 20 g short");

  await page.goto("/demo");
  await expect(page.getByTestId("readiness-status")).toHaveText("Needs attention");
  await expect(page.getByTestId("readiness-gap")).toHaveText("20 g");
  await page.goto("/todo");
  await expect(page.getByTestId("card-readiness-p_bleach")).toContainText("Check bleach powder for tomorrow");

  await page.goto("/plan");
  await page.getByTestId("what-if").click();
  await expect(page.getByTestId("what-if-result")).toContainText("150 g");
  await expect(page.getByTestId("what-if-result")).toContainText("about 70 g short");
  await expect(page.getByTestId("plan-count-Lightening")).toHaveText("2 booked");

  await page.goto("/entry");
  await page.getByTestId("example-received-bleach").click();
  await page.getByRole("button", { name: "Check this entry" }).click();
  await page.waitForURL(/entry\/review/);
  await page.getByTestId("confirm-save").click();
  await expect(page.getByTestId("after-p_bleach")).toHaveText("580 g");
  await expect(page.getByTestId("readiness-cleared-readiness-p_bleach")).toBeVisible();
  await page.goto("/demo");
  await expect(page.getByTestId("readiness-status")).toHaveText("Looks covered");
});

test("Voice booking: a simulator booking is reviewed in salon time, saved, and shows on the plan after a reload", async ({ page }) => {
  const tomorrow = formatBookingDay(businessDayStart(new Date(), 1));
  await simulate(page, "book-colour-tomorrow");
  await expect(page.getByRole("heading", { name: "Is this correct?" })).toBeVisible();
  for (const [i, time] of ["11:00 AM", "2:00 PM", "5:00 PM"].entries()) {
    const row = page.getByTestId(`review-appointment-${i}`);
    await expect(row).toContainText("Colour service");
    await expect(row.getByTestId("appointment-day")).toHaveText(tomorrow);
    await expect(row.getByTestId("appointment-time")).toHaveText(time);
  }
  // Nothing is booked before confirmation.
  const review = page.url();
  await page.goto("/plan");
  await expect(page.getByTestId("booking-219")).toBeVisible();
  await expect(page.locator("li").filter({ hasText: /colour service appointment/ })).toHaveCount(0);
  await page.goto(review);

  await page.getByTestId("confirm-save").click();
  await expect(page.getByRole("heading", { name: "Saved. Your plan is updated." })).toBeVisible();
  await expect(page.getByText("3 appointments booked.")).toBeVisible();
  await page.getByRole("link", { name: "See the plan" }).click();
  await page.waitForURL(/\/plan$/);
  await page.reload();
  const colour = page.locator("li").filter({ hasText: "3 colour service appointments" });
  await expect(colour).toBeVisible();
  for (const time of ["11:00 AM", "2:00 PM", "5:00 PM"]) await expect(colour).toContainText(`at ${time}`);
  await expect(page.getByTestId("booking-219")).toHaveText("Service 219 at 11:00 AM");

  // Activity lists each booking as a plan change, with no detail link.
  await page.goto("/activity");
  const plan = page.getByTestId("activity-plan").filter({ hasText: "Booked Colour service at 2:00 PM tomorrow (service 222)" });
  await expect(plan).toContainText("Voice");
  await expect(plan.getByRole("link")).toHaveCount(0);
});

test("At-risk bookings: a simulator question names tomorrow's bookings and the shortfall, read-only", async ({ page }) => {
  await simulate(page, "consume-bleach-218");
  await confirm(page);
  await page.goto("/entry");
  await page.getByTestId("sim-ask-at-risk-bookings").click();
  await expect(page.getByRole("heading", { name: "Bookings at risk" })).toBeVisible();
  await expect(page.getByText("2 bookings tomorrow are at risk: Lightening at 11:00 AM (service 219) and Lightening at 3:00 PM (service 220). Bleach powder is about 20 g short.")).toBeVisible();
  expect(await balanceOf(page.request, "p_bleach")).toBe("80");
});

test("Voice recipe: a simulator recipe shows old and new amounts, saves, and the plan uses it after a reload", async ({ page }) => {
  await page.goto("/plan");
  const screen = await page.request.post("/api/plan/requirements", { data: { serviceType: "Colour service", productId: "p_mocha53", quantity: "50" } });
  expect(screen.ok()).toBe(true);

  // An amount that wasn't said blocks Confirm.
  await simulate(page, "edge-recipe-missing-amount");
  await expect(page.getByText("How much does one appointment use?")).toBeVisible();
  await expect(page.getByTestId("confirm-save")).toBeDisabled();

  await simulate(page, "recipe-hair-colour");
  await expect(page.getByRole("heading", { name: "Is this correct?" })).toBeVisible();
  await expect(page.getByTestId("recipe-service")).toHaveText("Colour service");
  const colour = page.getByTestId("recipe-line-0");
  await expect(colour).toContainText("Mocha 5.3");
  await expect(colour.getByTestId("recipe-new")).toHaveText("60 g");
  await expect(colour.getByTestId("recipe-previous")).toHaveText("was 50 g");
  await expect(page.getByTestId("recipe-line-1").getByTestId("recipe-previous")).toHaveText("No change");
  await expect(page.getByTestId("recipe-new-service")).toHaveCount(0);

  await page.getByTestId("confirm-save").click();
  await expect(page.getByRole("heading", { name: "Saved. Your plan is updated." })).toBeVisible();
  await expect(page.getByText(/Colour service now uses 60 g Mocha 5\.3 and 90 ml Developer 20 vol per appointment/)).toBeVisible();
  await expect(page.getByTestId("saved-recipe-p_mocha53")).toContainText("Was 50 g");
  await page.getByRole("link", { name: "See the plan" }).click();
  await page.waitForURL(/\/plan$/);
  await page.reload();
  await expect(page.getByLabel("Mocha 5.3 per Colour service appointment, in g")).toHaveValue("60");
});

test("Voice undo: a simulator undo reverses the last usage and Activity shows it as undone", async ({ page }) => {
  await simulate(page, "consume-bleach-218");
  await confirm(page);
  expect(await balanceOf(page.request, "p_bleach")).toBe("80");

  await simulate(page, "undo-last");
  await expect(page.getByRole("heading", { name: "Is this correct?" })).toBeVisible();
  await expect(page.getByTestId("undo-target")).toContainText("Undo: Used 40 g of Bleach powder at ");
  await expect(page.getByTestId("undo-line-p_bleach").getByTestId("undo-balance")).toHaveText("80 g → 120 g");
  // Nothing changes before confirmation.
  expect(await balanceOf(page.request, "p_bleach")).toBe("80");

  await confirm(page);
  await expect(page.getByTestId("undo-summary")).toContainText("Undone: Used 40 g of Bleach powder.");
  await expect(page.getByTestId("after-p_bleach")).toHaveText("120 g");
  expect(await balanceOf(page.request, "p_bleach")).toBe("120");

  // Service 218 has no recorded use again.
  await page.goto("/todo");
  await expect(page.getByTestId("card-missing-218")).toBeVisible();

  await page.goto("/activity");
  const usage = page.getByRole("listitem").filter({ hasText: "Priya used products for service 218" }).filter({ hasNotText: "Undo of" });
  await expect(usage.getByTestId("chip-undone")).toHaveText("Undone");
  await page.getByText("Undo of Priya used products for service 218").click();
  await page.waitForURL(/\/activity\/[0-9a-f-]{36}$/);
  await page.getByTestId("link-undone-entry").click();
  await expect(page.getByTestId("link-undo-entry")).toBeVisible();
});

test("Talk to BoloStock: one assistant on every screen, typed or spoken, nothing sent until asked @mobile", async ({ page, isMobile }) => {
  await page.goto("/stock");
  await page.getByTestId(isMobile ? "talk-mobile" : "talk-sidebar").click();
  const panel = page.getByTestId("assistant");
  await expect(panel.getByRole("heading", { name: "Talk to BoloStock" })).toBeVisible();
  await expect(panel.getByText("Speak or type. Nothing changes until you confirm.")).toBeVisible();
  // Tapping an example fills the sentence in; it is not sent or "spoken" for the visitor.
  await panel.getByTestId("assistant-example-ready").click();
  await expect(panel.getByTestId("assistant-text")).toHaveValue("Are we ready for tomorrow?");
  await expect(panel.getByTestId("assistant-answer")).toHaveCount(0);
  // Without voice keys (as in CI and Docker) a typed sentence fails safely and points to the form.
  await panel.getByTestId("assistant-send").click();
  await expect(panel.getByTestId("assistant-status")).toHaveText(/Nothing was saved|Voice isn't available here/);
  await expect(panel.getByRole("link", { name: /Record stock with a form/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel.getByRole("heading", { name: "Talk to BoloStock" })).toHaveCount(0);

  // Home's quick starts open the same assistant with a sentence ready, and so does a link (/demo?say=...).
  await page.goto("/demo");
  await page.getByTestId("chip-book").click();
  await expect(panel.getByTestId("assistant-text")).toHaveValue(/hair colour appointments tomorrow/);
  await page.goto("/demo?say=What%20should%20I%20order%3F");
  await expect(panel.getByTestId("assistant-text")).toHaveValue("What should I order?");
  await expect(page).toHaveURL(/\/demo$/);
});

test("Landing: a use-case sentence opens the live demo with it ready to send, never sent for you @mobile", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("hero-watch")).toHaveAttribute("href", "#see-it");
  const first = page.getByTestId("use-case-try").first();
  const sentence = (await first.innerText()).replace(/[\u201c\u201d]/g, "").trim();
  await first.click();
  await page.waitForURL(/\/demo$/);
  const panel = page.getByTestId("assistant");
  await expect(panel.getByTestId("assistant-text")).toHaveValue(sentence);
  await expect(panel.getByTestId("assistant-answer")).toHaveCount(0);
});
