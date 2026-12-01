/**
 * Builds the read-only recognition context the host gives the voice package
 * (PRD section 11). Product names, aliases and allowed units only: no prices,
 * no balances, no history. Pure so it can also generate the sample JSON file.
 */
import type { VoiceContextV1 } from "@/packages/contracts/voice";
import { allowedUnits } from "@/lib/ledger/units";

export const VOICE_LOCALE = "en-IN";

export function buildVoiceContext(input: {
  products: Array<{ code: string; name: string; shortName: string; aliases: string[]; baseUnit: string; packUnit: string; packQuantity: string; active?: boolean }>;
  employees: Array<{ code: string; name: string }>;
  serviceReferences: string[];
  /** Service types the salon can book (those with material estimates). */
  serviceTypes?: string[];
  locale?: string;
}): VoiceContextV1 {
  return {
    schemaVersion: "1.0",
    locale: input.locale ?? VOICE_LOCALE,
    allowedIntents: ["CONSUME", "RECEIVE", "WASTE", "CORRECT", "ASK"],
    products: input.products
      .filter((p) => p.active !== false)
      .map((p) => ({
        id: p.code,
        name: p.name,
        aliases: [p.shortName, ...p.aliases].filter((a, i, all) => all.findIndex((x) => x.toLowerCase() === a.toLowerCase()) === i),
        units: allowedUnits(p),
      })),
    employees: input.employees.map((e) => ({ id: e.code, name: e.name })),
    recentServiceReferences: input.serviceReferences.slice(0, 20),
    ...(input.serviceTypes ? { serviceTypes: input.serviceTypes } : {}),
  };
}
