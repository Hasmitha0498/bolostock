/**
 * Saluna Studio sample salon. Fictional business, fictional people.
 *
 * This is the single source of truth for the demo baseline. Starting balances
 * are NOT stored anywhere: each product gets an opening-stock movement that is
 * calculated so that opening + receipts - usage - waste equals the approved
 * starting balance. Every chart and card then reads these same ledger rows.
 *
 * Pure module: no database access, so the arithmetic can be unit tested.
 */

import { READINESS_SCENARIO } from "./scenario";

/** Bump when the sample data changes: existing visitor sessions are re-seeded on their next visit. */
export const SEED_VERSION = 2;

export const BUSINESS = {
  name: "Saluna Studio",
  sampleLabel: "Sample salon",
  currency: "INR",
  locale: "en-IN",
} as const;

export type SupplierSeed = { code: string; name: string; leadDays: number };
export type EmployeeSeed = { code: string; name: string; role: string };
export type ProductSeed = {
  code: string;
  name: string;
  shortName: string;
  variant: string | null;
  category: string;
  aliases: string[];
  baseUnit: string;
  packUnit: string;
  packQuantity: string;
  wholeUnitsOnly: boolean;
  unitCost: string;
  supplier: string;
  leadDays: number;
  minStock: string;
  safetyStock: string;
  /** Approved balance at demo start. Used only to derive the opening movement. */
  startingBalance: string;
};

export const SUPPLIERS: SupplierSeed[] = [
  { code: "s_colourhouse", name: "ColourHouse Supplies", leadDays: 10 },
  { code: "s_shine", name: "Shine Salon Wholesale", leadDays: 3 },
  { code: "s_carekart", name: "CareKart Professional", leadDays: 5 },
];

export const EMPLOYEES: EmployeeSeed[] = [
  { code: "e_priya", name: "Priya", role: "Senior stylist" },
  { code: "e_ananya", name: "Ananya", role: "Colour specialist" },
  { code: "e_rahul", name: "Rahul", role: "Stylist" },
  { code: "e_meera", name: "Meera", role: "Junior stylist" },
];

export const PRODUCTS: ProductSeed[] = [
  {
    code: "p_mocha53",
    name: "Mocha 5.3 hair colour",
    shortName: "Mocha 5.3",
    variant: "Shade 5.3",
    category: "Hair colour",
    aliases: ["mocha 5.3", "mocha", "mocha five point three", "mocha colour", "5.3"],
    baseUnit: "g",
    packUnit: "tube",
    packQuantity: "100",
    wholeUnitsOnly: false,
    unitCost: "9",
    supplier: "s_colourhouse",
    leadDays: 10,
    minStock: "300",
    safetyStock: "100",
    startingBalance: "830",
  },
  {
    code: "p_developer20",
    name: "Developer 20 vol",
    shortName: "Developer 20 vol",
    variant: "20 volume",
    category: "Colour chemicals",
    aliases: ["developer", "developer 20 vol", "20 volume developer", "20 vol developer", "developer 20"],
    baseUnit: "ml",
    packUnit: "bottle",
    packQuantity: "1000",
    wholeUnitsOnly: false,
    unitCost: "0.90",
    supplier: "s_colourhouse",
    leadDays: 10,
    minStock: "1000",
    safetyStock: "300",
    startingBalance: "3000",
  },
  {
    code: "p_bleach",
    name: "Bleach powder",
    shortName: "Bleach powder",
    variant: null,
    category: "Colour chemicals",
    aliases: ["bleach", "bleach powder", "lightener"],
    baseUnit: "g",
    packUnit: "tin",
    packQuantity: "500",
    wholeUnitsOnly: false,
    unitCost: "2.80",
    supplier: "s_shine",
    leadDays: 3,
    minStock: "200",
    safetyStock: "100",
    startingBalance: String(READINESS_SCENARIO.openingStockGrams),
  },
  {
    code: "p_toner",
    name: "Toner",
    shortName: "Toner",
    variant: null,
    category: "Hair colour",
    aliases: ["toner", "hair toner"],
    baseUnit: "ml",
    packUnit: "bottle",
    packQuantity: "250",
    wholeUnitsOnly: false,
    unitCost: "2",
    supplier: "s_colourhouse",
    leadDays: 10,
    minStock: "100",
    safetyStock: "50",
    startingBalance: "250",
  },
  {
    code: "p_argan",
    name: "Argan serum",
    shortName: "Argan serum",
    variant: null,
    category: "Hair care",
    aliases: ["argan serum", "argan", "argan oil", "serum"],
    baseUnit: "bottle",
    packUnit: "bottle",
    packQuantity: "1",
    wholeUnitsOnly: true,
    unitCost: "650",
    supplier: "s_carekart",
    leadDays: 5,
    minStock: "2",
    safetyStock: "1",
    startingBalance: "12",
  },
  {
    code: "p_keratin",
    name: "Keratin mask",
    shortName: "Keratin mask",
    variant: null,
    category: "Hair care",
    aliases: ["keratin mask", "keratin", "mask", "hair mask"],
    baseUnit: "g",
    packUnit: "tub",
    packQuantity: "500",
    wholeUnitsOnly: false,
    unitCost: "1.60",
    supplier: "s_carekart",
    leadDays: 5,
    minStock: "500",
    safetyStock: "200",
    startingBalance: "1800",
  },
  {
    code: "p_shampoo",
    name: "Shampoo",
    shortName: "Shampoo",
    variant: "1 litre bottle",
    category: "Wash and care",
    aliases: ["shampoo"],
    baseUnit: "bottle",
    packUnit: "bottle",
    packQuantity: "1",
    wholeUnitsOnly: true,
    unitCost: "450",
    supplier: "s_carekart",
    leadDays: 5,
    minStock: "2",
    safetyStock: "1",
    startingBalance: "6",
  },
  {
    code: "p_conditioner",
    name: "Conditioner",
    shortName: "Conditioner",
    variant: "1 litre bottle",
    category: "Wash and care",
    aliases: ["conditioner"],
    baseUnit: "bottle",
    packUnit: "bottle",
    packQuantity: "1",
    wholeUnitsOnly: true,
    unitCost: "550",
    supplier: "s_carekart",
    leadDays: 5,
    minStock: "2",
    safetyStock: "1",
    startingBalance: "4",
  },
  {
    code: "p_gel",
    name: "Styling gel",
    shortName: "Styling gel",
    variant: null,
    category: "Styling",
    aliases: ["styling gel", "gel", "hair gel"],
    baseUnit: "g",
    packUnit: "tub",
    packQuantity: "300",
    wholeUnitsOnly: false,
    unitCost: "1.10",
    supplier: "s_shine",
    leadDays: 3,
    minStock: "150",
    safetyStock: "60",
    startingBalance: "900",
  },
  {
    code: "p_foil",
    name: "Foil sheets",
    shortName: "Foil sheets",
    variant: null,
    category: "Salon supplies",
    aliases: ["foil", "foil sheets", "foils", "foil sheet"],
    baseUnit: "sheet",
    packUnit: "pack",
    packQuantity: "100",
    wholeUnitsOnly: true,
    unitCost: "2",
    supplier: "s_shine",
    leadDays: 3,
    minStock: "100",
    safetyStock: "50",
    startingBalance: "250",
  },
];

/**
 * Recorded daily usage for the 14 sample days before the demo day.
 * Index 0 is 14 days before today, index 13 is yesterday.
 * Mocha has no usage before the final seven days (PRD: opening 1,320 g, then 60, 80, 70, 60, 90, 50, 80).
 */
const LAST_SEVEN: Record<string, number[]> = {
  p_mocha53: [60, 80, 70, 60, 90, 50, 80],
  p_developer20: [90, 120, 100, 90, 130, 80, 90],
  p_bleach: [50, 70, 60, 50, 70, 60, 60],
  p_toner: [20, 10, 20, 10, 20, 15, 10],
  p_foil: [30, 40, 20, 30, 40, 30, 30],
  p_keratin: [80, 100, 60, 90, 70, 100, 80],
  p_shampoo: [0, 1, 0, 1, 0, 1, 0],
  p_conditioner: [1, 0, 0, 1, 0, 1, 0],
  p_gel: [30, 40, 20, 30, 40, 30, 20],
  p_argan: [0, 0, 0, 0, 0, 0, 0],
};

const EARLIER_SEVEN: Record<string, number[]> = {
  ...LAST_SEVEN,
  p_mocha53: [0, 0, 0, 0, 0, 0, 0],
  // One bottle of argan serum used 12 days ago.
  p_argan: [0, 0, 1, 0, 0, 0, 0],
};

export function dailyUsage(code: string, dayOffset: number): number {
  // dayOffset: -14 .. -1
  if (dayOffset >= -7) return LAST_SEVEN[code]?.[dayOffset + 7] ?? 0;
  return EARLIER_SEVEN[code]?.[dayOffset + 14] ?? 0;
}

const COLOUR_SERVICE_PRODUCTS = ["p_mocha53", "p_developer20", "p_bleach", "p_toner", "p_foil"];
const CARE_SERVICE_PRODUCTS = ["p_keratin", "p_shampoo", "p_conditioner", "p_gel", "p_argan"];
const COLOUR_STYLISTS = ["e_priya", "e_ananya", "e_meera"];
const CARE_STYLISTS = ["e_rahul", "e_meera", "e_ananya"];

/**
 * Salon-defined planning estimates per appointment, in each product's base unit.
 * Lightening's bleach figure comes from the canonical readiness scenario.
 */
export const SERVICE_REQUIREMENTS: Array<{ serviceType: string; product: string; quantity: string }> = [
  { serviceType: READINESS_SCENARIO.serviceType, product: READINESS_SCENARIO.productCode, quantity: String(READINESS_SCENARIO.requiredGramsPerAppointment) },
  { serviceType: READINESS_SCENARIO.serviceType, product: "p_developer20", quantity: "100" },
  { serviceType: READINESS_SCENARIO.serviceType, product: "p_foil", quantity: "20" },
  { serviceType: "Colour service", product: "p_mocha53", quantity: "60" },
  { serviceType: "Colour service", product: "p_developer20", quantity: "90" },
  { serviceType: "Hair care and styling", product: "p_keratin", quantity: "80" },
  { serviceType: "Hair care and styling", product: "p_gel", quantity: "30" },
];

export type SeedLine = {
  product: string;
  enteredQuantity: string;
  enteredUnit: string;
  baseQuantity: string;
  direction: 1 | -1;
  wasteReason?: string;
};

export type SeedTransaction = {
  key: string;
  type: "OPENING" | "RECEIVE" | "CONSUME" | "WASTE";
  dayOffset: number;
  /** Minutes after 00:00 IST on that day. */
  minuteOfDay: number;
  actor: string | null;
  service: string | null;
  note: string | null;
  lines: SeedLine[];
};

export type SeedService = {
  reference: string;
  employee: string;
  serviceType: string;
  dayOffset: number;
  minuteOfDay: number;
};

export type SeedPlan = {
  services: SeedService[];
  transactions: SeedTransaction[];
};

const RECEIPTS: Array<{ dayOffset: number; minuteOfDay: number; supplier: string; lines: Array<[string, number]> }> = [
  { dayOffset: -12, minuteOfDay: 9 * 60 + 30, supplier: "s_shine", lines: [["p_bleach", 1], ["p_foil", 2], ["p_gel", 1]] },
  { dayOffset: -10, minuteOfDay: 9 * 60 + 45, supplier: "s_colourhouse", lines: [["p_developer20", 2], ["p_toner", 1]] },
  { dayOffset: -9, minuteOfDay: 10 * 60, supplier: "s_carekart", lines: [["p_keratin", 2], ["p_shampoo", 6], ["p_conditioner", 4]] },
];

const WASTE = { dayOffset: -2, minuteOfDay: 17 * 60 + 30, actor: "e_meera", product: "p_toner", quantity: 50, reason: "Spilled" };

function product(code: string): ProductSeed {
  const p = PRODUCTS.find((x) => x.code === code);
  if (!p) throw new Error(`Unknown product ${code}`);
  return p;
}

/** Builds the complete sample history. Opening balances are derived, never typed in. */
export function buildSeedPlan(): SeedPlan {
  const services: SeedService[] = [];
  const history: SeedTransaction[] = [];

  let ref = 190;
  for (let day = -14; day <= -1; day++) {
    const i = day + 14;
    const colour: SeedService = {
      reference: String(ref++),
      employee: COLOUR_STYLISTS[i % COLOUR_STYLISTS.length],
      serviceType: "Colour service",
      dayOffset: day,
      minuteOfDay: 11 * 60 + (i % 3) * 20,
    };
    const care: SeedService = {
      reference: String(ref++),
      employee: CARE_STYLISTS[i % CARE_STYLISTS.length],
      serviceType: "Hair care and styling",
      dayOffset: day,
      minuteOfDay: 15 * 60 + (i % 4) * 15,
    };
    services.push(colour, care);

    for (const [svc, codes] of [
      [colour, COLOUR_SERVICE_PRODUCTS],
      [care, CARE_SERVICE_PRODUCTS],
    ] as const) {
      const lines: SeedLine[] = [];
      for (const code of codes) {
        const amount = dailyUsage(code, day);
        if (amount <= 0) continue;
        const p = product(code);
        lines.push({
          product: code,
          enteredQuantity: String(amount),
          enteredUnit: p.baseUnit,
          baseQuantity: String(amount),
          direction: -1,
        });
      }
      if (lines.length) {
        history.push({
          key: `consume-${svc.reference}`,
          type: "CONSUME",
          dayOffset: day,
          minuteOfDay: svc.minuteOfDay + 40,
          actor: svc.employee,
          service: svc.reference,
          note: null,
          lines,
        });
      }
    }
  }

  // Today's booked service for Priya. No usage recorded yet.
  services.push({ reference: "218", employee: "e_priya", serviceType: "Colour service", dayOffset: 0, minuteOfDay: 10 * 60 });

  // Tomorrow's plan: the lightening appointments from the canonical readiness scenario.
  const tomorrowStylists = ["e_ananya", "e_meera", "e_priya", "e_rahul"];
  for (let i = 0; i < READINESS_SCENARIO.plannedAppointments; i++) {
    services.push({
      reference: String(219 + i),
      employee: tomorrowStylists[i % tomorrowStylists.length],
      serviceType: READINESS_SCENARIO.serviceType,
      dayOffset: 1,
      minuteOfDay: 11 * 60 + i * 4 * 60,
    });
  }

  for (const r of RECEIPTS) {
    history.push({
      key: `receive-${r.dayOffset}-${r.supplier}`,
      type: "RECEIVE",
      dayOffset: r.dayOffset,
      minuteOfDay: r.minuteOfDay,
      actor: null,
      service: null,
      note: `Delivery from ${SUPPLIERS.find((s) => s.code === r.supplier)?.name}`,
      lines: r.lines.map(([code, packs]) => {
        const p = product(code);
        return {
          product: code,
          enteredQuantity: String(packs),
          enteredUnit: p.packUnit,
          baseQuantity: String(packs * Number(p.packQuantity)),
          direction: 1 as const,
        };
      }),
    });
  }

  history.push({
    key: "waste-toner-spill",
    type: "WASTE",
    dayOffset: WASTE.dayOffset,
    minuteOfDay: WASTE.minuteOfDay,
    actor: WASTE.actor,
    service: null,
    note: null,
    lines: [
      {
        product: WASTE.product,
        enteredQuantity: String(WASTE.quantity),
        enteredUnit: product(WASTE.product).baseUnit,
        baseQuantity: String(WASTE.quantity),
        direction: -1,
        wasteReason: WASTE.reason,
      },
    ],
  });

  // Derive opening balances: opening = starting balance - inflows + outflows.
  const net = new Map<string, number>();
  for (const t of history) {
    for (const l of t.lines) {
      net.set(l.product, (net.get(l.product) ?? 0) + l.direction * Number(l.baseQuantity));
    }
  }
  const opening: SeedTransaction = {
    key: "opening",
    type: "OPENING",
    dayOffset: -30,
    minuteOfDay: 9 * 60,
    actor: null,
    service: null,
    note: "Opening stock for the sample salon",
    lines: PRODUCTS.map((p) => {
      // All sample quantities are whole numbers, so plain integer maths is exact here.
      const openingQty = Number(p.startingBalance) - (net.get(p.code) ?? 0);
      if (!Number.isInteger(openingQty) || openingQty <= 0) {
        throw new Error(`Sample history for ${p.code} does not reconcile (opening ${openingQty}).`);
      }
      return {
        product: p.code,
        enteredQuantity: String(openingQty),
        enteredUnit: p.baseUnit,
        baseQuantity: String(openingQty),
        direction: 1 as const,
      };
    }),
  };

  const transactions = [opening, ...history].sort(
    (a, b) => a.dayOffset - b.dayOffset || a.minuteOfDay - b.minuteOfDay,
  );
  return { services, transactions };
}
