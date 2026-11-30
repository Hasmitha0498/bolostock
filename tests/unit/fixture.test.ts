import { describe, expect, it } from "vitest";
import { PRODUCTS, buildSeedPlan, dailyUsage } from "@/lib/demo/fixture";

describe("Saluna Studio sample history", () => {
  const plan = buildSeedPlan();

  function balanceOf(code: string) {
    return plan.transactions.flatMap((t) => t.lines).filter((l) => l.product === code).reduce((n, l) => n + l.direction * Number(l.baseQuantity), 0);
  }

  it("derives every approved starting balance from the ledger", () => {
    for (const p of PRODUCTS) expect(balanceOf(p.code)).toBe(Number(p.startingBalance));
  });

  it("opens Mocha 5.3 at 1,320 g and uses 490 g over seven days", () => {
    const opening = plan.transactions.find((t) => t.type === "OPENING")!;
    expect(opening.lines.find((l) => l.product === "p_mocha53")!.baseQuantity).toBe("1320");
    const series = [-7, -6, -5, -4, -3, -2, -1].map((d) => dailyUsage("p_mocha53", d));
    expect(series).toEqual([60, 80, 70, 60, 90, 50, 80]);
    expect(series.reduce((a, b) => a + b, 0)).toBe(490);
    const mochaMoves = plan.transactions.filter((t) => t.lines.some((l) => l.product === "p_mocha53"));
    expect(mochaMoves.filter((t) => t.type !== "OPENING").every((t) => t.type === "CONSUME" && t.dayOffset >= -7)).toBe(true);
  });

  it("records 50 ml of toner wasted because it spilled", () => {
    const waste = plan.transactions.filter((t) => t.type === "WASTE");
    expect(waste).toHaveLength(1);
    expect(waste[0].lines[0]).toMatchObject({ product: "p_toner", baseQuantity: "50", wasteReason: "Spilled" });
  });

  it("never lets any product go below zero in the history", () => {
    const running = new Map<string, number>();
    for (const t of plan.transactions) {
      for (const l of t.lines) {
        const next = (running.get(l.product) ?? 0) + l.direction * Number(l.baseQuantity);
        expect(next, `${l.product} on day ${t.dayOffset}`).toBeGreaterThanOrEqual(0);
        running.set(l.product, next);
      }
    }
  });

  it("books service 218 for Priya today with no usage yet", () => {
    expect(plan.services.find((x) => x.reference === "218")).toMatchObject({ employee: "e_priya", dayOffset: 0 });
    expect(plan.transactions.some((t) => t.service === "218")).toBe(false);
  });
});
