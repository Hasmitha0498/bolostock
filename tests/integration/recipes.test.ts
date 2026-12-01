/**
 * Setting a service's recipe (per-appointment estimates) by voice: draft -> review -> confirm.
 * Products resolve like stock lines, nothing is guessed, unmentioned products are kept,
 * readiness follows the new amounts, and the ledger is never touched.
 */
import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { VOICE_FIXTURES } from "@/fixtures/voice/commands";
import { listRequirements, setRequirement } from "@/lib/analytics/plan";
import { computeReadiness } from "@/lib/analytics/readiness";
import { handleInterpretation } from "@/lib/integrations/voice";
import { getBalances, getServiceCost, getTransactionValue } from "@/lib/ledger/catalog";
import { commitDraft } from "@/lib/ledger/commit";
import { commitPlanDraft } from "@/lib/plan/commit";
import { knownServiceTypes, prepareBookingDraft, prepareRecipeDraft } from "@/lib/plan/prepare";
import type { PlanDraft } from "@/lib/plan/types";
import { closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

const fx = (id: string) => ({ ...VOICE_FIXTURES.find((f) => f.id === id)!.interpretation, requestId: `req-${id}` });
const line = (productId: string | null, quantity: number | string | null, unit: string | null, extra: Record<string, unknown> = {}) => ({
  spokenProduct: productId ?? "",
  productId,
  quantity,
  unit,
  ...extra,
});
const recipe = (serviceType: string, lines: unknown[], extra: Record<string, unknown> = {}) => ({
  kind: "SET_RECIPE",
  source: "VOICE",
  transcript: "test recipe",
  recipe: { serviceType, lines },
  ...extra,
});
const codes = (d: PlanDraft) => d.issues.map((i) => i.code);

async function estimates(sessionId: string, serviceType: string) {
  const rows = (await listRequirements(db(), sessionId)).filter((r) => r.serviceType === serviceType);
  return Object.fromEntries(rows.map((r) => [r.productId, String(Number(r.quantity))]));
}

async function recipeChanges(sessionId: string) {
  return db()
    .select()
    .from(s.planChanges)
    .where(and(eq(s.planChanges.sessionId, sessionId), eq(s.planChanges.kind, "RECIPE")))
    .orderBy(s.planChanges.createdAt);
}

/** Everything the ledger says: every line as stored, every balance, and each entry's and service's recorded cost. */
async function ledgerSnapshot(sessionId: string) {
  const lines = await db().select().from(s.inventoryLines).where(eq(s.inventoryLines.sessionId, sessionId)).orderBy(s.inventoryLines.id);
  const transactions = await db().select({ id: s.inventoryTransactions.id }).from(s.inventoryTransactions).where(eq(s.inventoryTransactions.sessionId, sessionId));
  const services = await db().select({ id: s.services.id }).from(s.services).where(eq(s.services.sessionId, sessionId));
  const values: Record<string, string> = {};
  for (const t of transactions) values[t.id] = (await getTransactionValue(db(), sessionId, t.id)).toString();
  const costs: Record<string, string> = {};
  for (const x of services) costs[x.id] = (await getServiceCost(db(), sessionId, x.id)).toString();
  return { lines, balances: [...(await getBalances(db(), sessionId))].map(([id, v]) => [id, v.toString()]), values, costs };
}

describe("setting a recipe by voice", () => {
  it("shows each new amount next to the current one, and changes nothing until Confirm", async () => {
    const { session } = await newSession();
    await setRequirement(db(), session.id, { serviceType: "Colour service", productId: "p_mocha53", quantity: "50" });

    const r = await handleInterpretation(db(), session.id, fx("recipe-hair-colour"), "SIMULATOR");
    expect(r.kind).toBe("DRAFT");
    const draft = r.kind === "DRAFT" ? (r.draft as PlanDraft) : null;
    expect(draft).toMatchObject({ kind: "SET_RECIPE", status: "READY", issues: [], appointments: [] });
    expect(draft!.recipe).toMatchObject({ serviceType: "Colour service", newServiceType: false, kept: [] });
    expect(draft!.recipe!.lines.map((l) => [l.product?.code, l.quantity, l.previous])).toEqual([
      ["p_mocha53", "60", "50"],
      ["p_developer20", "90", "90"],
    ]);
    expect(await estimates(session.id, "Colour service")).toEqual({ p_mocha53: "50", p_developer20: "90" });
  });

  it("after confirm, two bookings need twice each amount; a second confirm changes nothing", async () => {
    const { session } = await newSession();
    await setRequirement(db(), session.id, { serviceType: "Colour service", productId: "p_mocha53", quantity: "50" });
    await setRequirement(db(), session.id, { serviceType: "Colour service", productId: "p_developer20", quantity: "80" });
    const booked = await prepareBookingDraft(db(), session.id, {
      kind: "BOOK",
      source: "VOICE",
      transcript: "two colour bookings",
      bookings: ["11:00", "02:00"].map((time) => ({ serviceType: "Colour service", day: "TOMORROW", time, spokenTime: time })),
    });
    await commitPlanDraft(db(), session.id, booked.draftId);

    const r = await handleInterpretation(db(), session.id, fx("recipe-hair-colour"), "SIMULATOR");
    const draft = r.kind === "DRAFT" ? (r.draft as PlanDraft) : null;
    const first = await commitPlanDraft(db(), session.id, draft!.draftId);
    const again = await commitPlanDraft(db(), session.id, draft!.draftId);
    expect(first).toMatchObject({
      kind: "SET_RECIPE",
      replayed: false,
      appointments: [],
      recipe: {
        serviceType: "Colour service",
        newServiceType: false,
        lines: [
          { productCode: "p_mocha53", before: "50", after: "60" },
          { productCode: "p_developer20", before: "80", after: "90" },
        ],
      },
    });
    expect(again).toEqual({ ...first, replayed: true });
    expect(await estimates(session.id, "Colour service")).toEqual({ p_mocha53: "60", p_developer20: "90" });

    const readiness = await computeReadiness(db(), session.id);
    const need = (code: string) => readiness.lines.find((l) => l.productCode === code)!.needs.find((n) => n.serviceType === "Colour service");
    expect(need("p_mocha53")).toEqual({ serviceType: "Colour service", appointments: 2, perAppointment: "60" });
    expect(need("p_developer20")).toEqual({ serviceType: "Colour service", appointments: 2, perAppointment: "90" });
    expect(readiness.lines.find((l) => l.productCode === "p_mocha53")!.required).toBe("120");

    // One RECIPE plan change from voice, with the transcript and the old and new amounts.
    const voice = (await recipeChanges(session.id)).filter((c) => c.source === "VOICE");
    expect(voice).toHaveLength(1);
    expect(voice[0]).toMatchObject({
      serviceType: "Colour service",
      transcript: "Hair colour needs 60 g colour and 90 ml developer.",
      draftId: draft!.draftId,
      before: { serviceType: "Colour service", products: [{ productCode: "p_mocha53", quantity: "50" }, { productCode: "p_developer20", quantity: "80" }] },
      after: { serviceType: "Colour service", products: [{ productCode: "p_mocha53", quantity: "60" }, { productCode: "p_developer20", quantity: "90" }] },
    });
  });

  it("keeps the estimates of products that weren't mentioned", async () => {
    const { session } = await newSession();
    const draft = await prepareRecipeDraft(db(), session.id, recipe("lightening", [line("p_bleach", 60, "g"), line("p_developer20", 120, "ml")]));
    expect(draft.status).toBe("READY");
    expect(draft.recipe!.serviceType).toBe("Lightening");
    expect(draft.recipe!.kept.map((k) => [k.code, k.quantity])).toEqual([["p_foil", "20"]]);
    await commitPlanDraft(db(), session.id, draft.draftId);
    expect(await estimates(session.id, "Lightening")).toEqual({ p_bleach: "60", p_developer20: "120", p_foil: "20" });
  });

  it("never changes a balance, a past entry or its cost", async () => {
    const { session } = await newSession();
    const used = await handleInterpretation(db(), session.id, fx("consume-service-218"), "SIMULATOR");
    if (used.kind !== "DRAFT") throw new Error("expected a draft");
    await commitDraft(db(), session.id, used.draft.draftId, key());
    const before = await ledgerSnapshot(session.id);

    const draft = await prepareRecipeDraft(db(), session.id, recipe("Colour service", [line("p_mocha53", 1, "tube"), line("p_developer20", 150, "ml")]));
    expect(draft.recipe!.lines[0]).toMatchObject({ quantity: "100", conversionText: "1 tube × 100 g = 100 g" });
    await commitPlanDraft(db(), session.id, draft.draftId);
    await setRequirement(db(), session.id, { serviceType: "Lightening", productId: "p_bleach", quantity: "75" });

    expect(await estimates(session.id, "Colour service")).toEqual({ p_mocha53: "100", p_developer20: "150" });
    expect(await ledgerSnapshot(session.id)).toEqual(before);
  });

  it("lists the shades to choose from when 'colour' could be more than one, with Confirm blocked", async () => {
    const { session } = await newSession();
    await db().insert(s.products).values({
      sessionId: session.id,
      code: "p_ash61",
      name: "Ash 6.1 hair colour",
      shortName: "Ash 6.1",
      category: "Hair colour",
      aliases: ["ash 6.1", "ash"],
      baseUnit: "g",
      packUnit: "tube",
      packQuantity: "100",
    });
    // Heard as just "colour", with no product chosen.
    const heard = await prepareRecipeDraft(db(), session.id, recipe("Colour service", [line(null, 60, "g", { spokenProduct: "colour" }), line("p_developer20", 90, "ml")]));
    expect(heard.status).toBe("NEEDS_CLARIFICATION");
    expect(heard.recipe!.lines[0].candidates.map((c) => c.code).sort()).toEqual(["p_ash61", "p_mocha53"]);
    // Or the voice package says it is ambiguous between the two shades.
    const ambiguous = await prepareRecipeDraft(
      db(),
      session.id,
      recipe("Colour service", [line(null, 60, "g", { spokenProduct: "colour", alternatives: ["p_mocha53", "p_ash61"] })]),
    );
    expect(codes(ambiguous)).toEqual(["PRODUCT_AMBIGUOUS"]);
    expect(ambiguous.recipe!.lines[0].candidates.map((c) => c.code)).toEqual(["p_mocha53", "p_ash61"]);
    await expect(commitPlanDraft(db(), session.id, ambiguous.draftId)).rejects.toMatchObject({ code: "DRAFT_NOT_READY" });
    expect(await estimates(session.id, "Colour service")).toEqual({ p_mocha53: "60", p_developer20: "90" });
  });

  it("asks instead of guessing for every other recipe problem", async () => {
    const { session } = await newSession();
    const cases: Array<[string, unknown]> = [
      ["QUANTITY_MISSING", recipe("Colour service", [line("p_mocha53", null, null)])],
      ["QUANTITY_NOT_POSITIVE", recipe("Colour service", [line("p_mocha53", 0, "g")])],
      ["QUANTITY_NOT_POSITIVE", recipe("Colour service", [line("p_mocha53", -5, "g")])],
      ["UNIT_UNSUPPORTED", recipe("Colour service", [line("p_developer20", 40, "g")])],
      ["UNIT_UNSUPPORTED", recipe("Colour service", [line("p_mocha53", 2, "spoons")])],
      ["QUANTITY_TOO_LARGE", recipe("Colour service", [line("p_mocha53", 2000, "tube")])],
      ["PRODUCT_NOT_FOUND", recipe("Colour service", [line("p_mocha535", 60, "g")])],
      ["PRODUCT_MISSING", recipe("Colour service", [line(null, 60, "g")])],
      ["RECIPE_PRODUCT_REPEATED", recipe("Colour service", [line("p_mocha53", 60, "g"), line("p_mocha53", 50, "g")])],
      ["RECIPE_LINES_MISSING", recipe("Colour service", [])],
      ["SERVICE_TYPE_MISSING", recipe("", [line("p_mocha53", 60, "g")])],
      // Close to an existing service: asked, never added as a near-duplicate.
      ["SERVICE_TYPE_UNCLEAR", recipe("Hair colour", [line("p_mocha53", 60, "g")])],
    ];
    for (const [code, input] of cases) {
      const draft = await prepareRecipeDraft(db(), session.id, input);
      expect(draft.status, code).toBe("NEEDS_CLARIFICATION");
      expect(codes(draft), code).toContain(code);
      await expect(commitPlanDraft(db(), session.id, draft.draftId), code).rejects.toMatchObject({ code: "DRAFT_NOT_READY" });
    }
    const unclear = await prepareRecipeDraft(db(), session.id, recipe("Hair colour", [line("p_mocha53", 60, "g")]));
    expect(unclear.issues[0].message).toBe('We heard "Hair colour". Did you mean Colour service? Please say the service\'s name as it is on your plan.');
    expect(await recipeChanges(session.id)).toHaveLength(0);
  });

  it("adds a new service when the words match no existing one, and marks it as new", async () => {
    const { session } = await newSession();
    const draft = await prepareRecipeDraft(db(), session.id, recipe("hair spa", [line("p_keratin", 40, "g")]));
    expect(draft.status).toBe("READY");
    expect(draft.recipe).toMatchObject({ serviceType: "Hair spa", newServiceType: true, kept: [] });
    expect(draft.issues).toEqual([expect.objectContaining({ code: "SERVICE_TYPE_NEW", severity: "warning" })]);
    expect(await knownServiceTypes(db(), session.id)).not.toContain("Hair spa");

    const result = await commitPlanDraft(db(), session.id, draft.draftId);
    expect(result.recipe).toEqual({ serviceType: "Hair spa", newServiceType: true, lines: [{ productCode: "p_keratin", productName: "Keratin mask", baseUnit: "g", before: null, after: "40" }] });
    expect(await knownServiceTypes(db(), session.id)).toContain("Hair spa");
    const [change] = await recipeChanges(session.id);
    expect(change).toMatchObject({ source: "VOICE", serviceType: "Hair spa", before: null });
  });
});

describe("plan screen estimate changes are recorded", () => {
  it("records one RECIPE plan change from the screen with the old and new amount", async () => {
    const { session } = await newSession();
    await setRequirement(db(), session.id, { serviceType: "Lightening", productId: "p_bleach", quantity: "55" });
    const changes = await recipeChanges(session.id);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      kind: "RECIPE",
      source: "SCREEN",
      transcript: null,
      serviceType: "Lightening",
      before: { serviceType: "Lightening", products: [{ productCode: "p_bleach", productName: "Bleach powder", baseUnit: "g", quantity: "50" }] },
      after: { serviceType: "Lightening", products: [{ productCode: "p_bleach", productName: "Bleach powder", baseUnit: "g", quantity: "55" }] },
    });
  });
});
