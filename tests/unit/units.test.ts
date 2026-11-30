import { describe, expect, it } from "vitest";
import { conversionFactor, normalizeUnit, implicitUnit } from "@/lib/ledger/units";

const mocha = { baseUnit: "g", packUnit: "tube", packQuantity: "100" };
const developer = { baseUnit: "ml", packUnit: "bottle", packQuantity: "1000" };
const shampoo = { baseUnit: "bottle", packUnit: "bottle", packQuantity: "1" };

describe("unit conversion", () => {
  it("normalises spoken unit words", () => {
    expect(normalizeUnit("grams")).toBe("g");
    expect(normalizeUnit("Tubes")).toBe("tube");
    expect(normalizeUnit("millilitres")).toBe("ml");
    expect(normalizeUnit("cups")).toBeNull();
  });
  it("converts packs using the catalogue pack size", () => {
    expect(conversionFactor(mocha, "tube")!.times(2).toString()).toBe("200");
    expect(conversionFactor(developer, "bottle")!.toString()).toBe("1000");
    expect(conversionFactor(mocha, "kg")!.toString()).toBe("1000");
  });
  it("never converts grams to millilitres", () => {
    expect(conversionFactor(mocha, "ml")).toBeNull();
    expect(conversionFactor(developer, "g")).toBeNull();
    expect(conversionFactor(developer, "tube")).toBeNull();
  });
  it("only treats the unit as implied when there is exactly one way to count", () => {
    expect(implicitUnit(shampoo)).toBe("bottle");
    expect(implicitUnit(mocha)).toBeNull();
  });
});
