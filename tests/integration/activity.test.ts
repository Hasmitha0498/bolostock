/**
 * What changed today: stock entries (undo entries included) and plan changes, merged newest first.
 */
import { afterAll, describe, expect, it } from "vitest";
import { VOICE_FIXTURES } from "@/fixtures/voice/commands";
import { changeAppointments, setRequirement } from "@/lib/analytics/plan";
import { answerQuestion } from "@/lib/analytics/questions";
import { getDashboard, listActivity, listStockActivity } from "@/lib/analytics/views";
import { handleInterpretation } from "@/lib/integrations/voice";
import { commitDraft } from "@/lib/ledger/commit";
import { commitReversal, prepareUndoDraft } from "@/lib/ledger/reverse";
import { formatDateTime } from "@/lib/format";
import { closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

const fx = (id: string) => ({ ...VOICE_FIXTURES.find((f) => f.id === id)!.interpretation, requestId: `req-${id}` });

describe("what changed today", () => {
  it("lists a usage, its undo and two bookings newest first, and counts each kind", async () => {
    const { session } = await newSession();
    const now = new Date();
    const at = (secondsAgo: number) => new Date(now.getTime() - secondsAgo * 1000);

    const used = await handleInterpretation(db(), session.id, fx("consume-bleach-218"), "SIMULATOR");
    if (used.kind !== "DRAFT") throw new Error("expected a draft");
    await commitDraft(db(), session.id, used.draft.draftId, key(), at(4));
    const undo = await prepareUndoDraft(db(), session.id, { kind: "UNDO", source: "SIMULATOR", transcript: "Undo the last stock update." }, at(3));
    await commitReversal(db(), session.id, undo!.draftId, at(3));
    await changeAppointments(db(), session.id, { serviceType: "Lightening", change: 1 }, at(2));
    await changeAppointments(db(), session.id, { serviceType: "Lightening", change: 1 }, at(1));

    const items = (await listActivity(db(), session.id, { limit: 30, now })).filter((i) => new Date(i.at) >= at(10));
    expect(items.map((i) => [i.kind, i.title])).toEqual([
      ["PLAN", "Booked Lightening at 12:15 PM tomorrow (service 222)"],
      ["PLAN", "Booked Lightening at 11:30 AM tomorrow (service 221)"],
      ["STOCK", "Undo of Priya used products for service 218"],
      ["STOCK", "Priya used products for service 218"],
    ]);
    expect(items[0]).toMatchObject({ source: "SCREEN", sourceLabel: "Plan screen" });

    const a = await answerQuestion(db(), session.id, { kind: "RECENT_ACTIVITY", period: "TODAY" }, now);
    expect(a.answer).toBe("2 stock entries and 2 plan changes today.");
    expect(a.evidence.map((e) => e.label)).toEqual(items.map((i) => i.title));
    expect(a.evidence[0]).toMatchObject({ value: "Booking", detail: `${formatDateTime(items[0].at)} · Plan screen` });
    expect(a.evidence[0].href).toBeUndefined();
    expect(a.evidence[3].href).toBe(`/activity/${items[3].id}`);

    // Stock-only views are unchanged.
    expect((await listStockActivity(db(), session.id, { limit: 2 })).map((i) => i.kind)).toEqual(["STOCK", "STOCK"]);
    expect((await getDashboard(db(), session.id, now)).recentActivity[0].title).toBe("Booked Lightening at 12:15 PM tomorrow (service 222)");
  });

  it("describes recipe changes with old and new amounts, and counts one of a kind in the singular", async () => {
    const { session } = await newSession();
    await setRequirement(db(), session.id, { serviceType: "Colour service", productId: "p_mocha53", quantity: "60" });
    const [item] = await listActivity(db(), session.id, { limit: 1 });
    expect(item).toMatchObject({ kind: "PLAN", planKind: "RECIPE" });
    expect(item.title).toMatch(/^Colour service recipe: Mocha 5\.3 60 g \(was \d+ g\)$/);
    expect((await answerQuestion(db(), session.id, { kind: "RECENT_ACTIVITY" })).answer).toBe("1 plan change today.");
  });

  it("says nothing has changed on a quiet day", async () => {
    const { session } = await newSession();
    const a = await answerQuestion(db(), session.id, { kind: "RECENT_ACTIVITY", period: "TODAY" });
    expect(a.answer).toBe("Nothing has changed today.");
    expect(a.evidence).toEqual([]);
  });
});
