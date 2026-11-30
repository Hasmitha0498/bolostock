/**
 * Unit handling. Only catalogue-defined conversions are allowed:
 *   - the product's base unit (factor 1)
 *   - the product's pack unit (factor = pack quantity, e.g. 1 tube = 100 g)
 *   - kg for gram products and litres for millilitre products
 * Grams are never converted to millilitres or vice versa.
 */
import { Decimal, dec } from "@/lib/decimal";

const UNIT_ALIASES: Record<string, string> = {
  g: "g", gm: "g", gms: "g", gram: "g", grams: "g", gramme: "g", grammes: "g", gr: "g",
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
  ml: "ml", mls: "ml", millilitre: "ml", millilitres: "ml", milliliter: "ml", milliliters: "ml", mil: "ml",
  l: "l", ltr: "l", litre: "l", litres: "l", liter: "l", liters: "l",
  bottle: "bottle", bottles: "bottle",
  sheet: "sheet", sheets: "sheet",
  tube: "tube", tubes: "tube",
  tin: "tin", tins: "tin",
  tub: "tub", tubs: "tub",
  pack: "pack", packs: "pack", packet: "pack", packets: "pack",
};

export function normalizeUnit(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase().replace(/\.$/, "");
  return UNIT_ALIASES[key] ?? null;
}

export type UnitProduct = { baseUnit: string; packUnit: string; packQuantity: string };

export function allowedUnits(p: UnitProduct): string[] {
  const units = [p.baseUnit];
  if (p.packUnit !== p.baseUnit) units.push(p.packUnit);
  if (p.baseUnit === "g") units.push("kg");
  if (p.baseUnit === "ml") units.push("l");
  return units;
}

/** Returns the factor that converts one `unit` into base units, or null when not allowed. */
export function conversionFactor(p: UnitProduct, unit: string): Decimal | null {
  if (unit === p.baseUnit) return dec(1);
  if (unit === p.packUnit) return dec(p.packQuantity);
  if (unit === "kg" && p.baseUnit === "g") return dec(1000);
  if (unit === "l" && p.baseUnit === "ml") return dec(1000);
  return null;
}

/** When a product can only be counted one way (e.g. shampoo bottles), the unit is not a guess. */
export function implicitUnit(p: UnitProduct): string | null {
  return p.baseUnit === p.packUnit && !["g", "ml"].includes(p.baseUnit) ? p.baseUnit : null;
}
