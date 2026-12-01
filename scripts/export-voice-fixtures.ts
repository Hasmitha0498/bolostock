/**
 * Writes the handoff files for the voice package from the single sources of truth:
 *   fixtures/voice/voice-context.sample.json  (catalogue context, PRD section 11)
 *   fixtures/voice/voice-fixtures.json        (golden commands and edge cases)
 *   fixtures/salon/catalogue.json             (the ten sample products, for reference)
 *   fixtures/readiness-scenario.json          (tomorrow's readiness scenario, for the workbook)
 * Run: npm run voice:fixtures
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { VOICE_FIXTURES } from "../fixtures/voice/commands";
import { EMPLOYEES, PRODUCTS, SERVICE_REQUIREMENTS, buildSeedPlan } from "../lib/demo/fixture";
import { buildVoiceContext } from "../lib/integrations/voice-context";
import { READINESS_SCENARIO, scenarioExpectations } from "../lib/demo/scenario";

const plan = buildSeedPlan();
const context = buildVoiceContext({
  products: PRODUCTS,
  employees: EMPLOYEES,
  serviceReferences: plan.services.map((s) => s.reference).reverse(),
  serviceTypes: [...new Set(SERVICE_REQUIREMENTS.map((r) => r.serviceType))].sort(),
});

mkdirSync("fixtures/voice", { recursive: true });
mkdirSync("fixtures/salon", { recursive: true });
writeFileSync("fixtures/voice/voice-context.sample.json", JSON.stringify(context, null, 2) + "\n");
writeFileSync(
  "fixtures/voice/voice-fixtures.json",
  JSON.stringify(
    VOICE_FIXTURES.map((f) => ({ id: f.id, group: f.group, expectHost: f.expectHost, expected: { ...f.interpretation, requestId: `req-${f.id}` } })),
    null,
    2,
  ) + "\n",
);
writeFileSync(
  "fixtures/salon/catalogue.json",
  JSON.stringify(
    PRODUCTS.map(({ code, name, category, baseUnit, packUnit, packQuantity, unitCost, leadDays, safetyStock, minStock, startingBalance, aliases }) => ({
      code, name, category, baseUnit, packUnit, packQuantity, unitCost, leadDays, safetyStock, minStock, startingBalance, aliases,
    })),
    null,
    2,
  ) + "\n",
);
console.log(`Wrote voice context (${context.products.length} products), ${VOICE_FIXTURES.length} voice fixtures and the salon catalogue.`);

// Canonical readiness scenario for the Excel workbook and pitch materials.
writeFileSync("fixtures/readiness-scenario.json", JSON.stringify({ inputs: READINESS_SCENARIO, expected: scenarioExpectations() }, null, 2) + "\n");
