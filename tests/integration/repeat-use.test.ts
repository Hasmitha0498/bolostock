import { afterAll, describe, expect, it } from "vitest";
import { commitDraft } from "@/lib/ledger/commit";
import { prepareDraft } from "@/lib/ledger/prepare";
import { getServiceCost, loadServices } from "@/lib/ledger/catalog";
import { closeDb, db, key, newSession } from "./helpers";

afterAll(closeDb);

const bleachFor = (serviceReference: string, transcript: string) => ({
  intent: "CONSUME" as const,
  source: "SIMULATOR" as const,
  transcript,
  serviceReference,
  lines: [{ spokenProduct: "bleach powder", productId: "p_bleach", quantity: 40, unit: "g" }],
});

async function serviceCost(sessionId: string, reference: string) {
  const svc = (await loadServices(db(), sessionId)).find((x) => x.reference === reference)!;
  return (await getServiceCost(db(), sessionId, svc.id)).toString();
}

describe("second use entry for the same service", () => {
  it("warns about earlier use for the service, still saves, and stays quiet for other services", async () => {
    const { session } = await newSession();

    const first = await prepareDraft(db(), session.id, {
      ...bleachFor("218", "Priya used 40 grams of bleach powder for service 218."),
      actorName: "Priya",
    });
    expect(first.status).toBe("READY");
    expect(first.issues.map((i) => i.code)).not.toContain("SERVICE_ALREADY_USED");
    await commitDraft(db(), session.id, first.draftId, key());
    expect(await serviceCost(session.id, "218")).toBe("112");

    const second = await prepareDraft(db(), session.id, {
      ...bleachFor("218", "Priya took 40 grams bleach for 218."),
      actorName: "Priya",
    });
    const warning = second.issues.find((i) => i.code === "SERVICE_ALREADY_USED")!;
    expect(warning).toMatchObject({ severity: "warning", field: "service" });
    expect(warning.lineIndex).toBeUndefined();
    expect(warning.message).toContain("Service 218 already has recorded use (40 g Bleach powder at ");
    expect(warning.message).toContain("Check this isn't a repeat before saving.");
    expect(warning.message).not.toContain("—");
    expect(second.status).toBe("READY");
    expect(second.service).toMatchObject({ currentCost: "112", costAfter: "224" });

    const saved = await commitDraft(db(), session.id, second.draftId, key());
    expect(saved.service).toMatchObject({ reference: "218", costBefore: "112", costAfter: "224" });

    const other = await prepareDraft(db(), session.id, bleachFor("219", "40 grams of bleach powder for service 219."));
    expect(other.status).toBe("READY");
    expect(other.issues.map((i) => i.code)).not.toContain("SERVICE_ALREADY_USED");
  });
});
