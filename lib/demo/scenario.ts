/**
 * The one canonical "tomorrow's readiness" scenario. The seed data, tests, the Excel
 * workbook and the pitch materials all read these numbers from here, so they can't drift.
 */
export const READINESS_SCENARIO = {
  scenario: "tomorrow_lightening_readiness",
  serviceType: "Lightening",
  productCode: "p_bleach",
  productName: "Bleach powder",
  openingStockGrams: 120,
  plannedAppointments: 2,
  requiredGramsPerAppointment: 50,
  consumedTodayGrams: 40,
  supplierLeadDays: 3,
  extraAppointmentCount: 1,
  receiptPackGrams: 500,
  heroSentence: "Priya used 40 grams of bleach powder for service 218.",
} as const;

/** Expected results, derived from the inputs above (never typed in by hand). */
export function scenarioExpectations(s = READINESS_SCENARIO) {
  const required = s.plannedAppointments * s.requiredGramsPerAppointment;
  const afterUse = s.openingStockGrams - s.consumedTodayGrams;
  const requiredWithExtra = (s.plannedAppointments + s.extraAppointmentCount) * s.requiredGramsPerAppointment;
  const afterReceipt = afterUse + s.receiptPackGrams;
  return {
    before: { available: s.openingStockGrams, required, surplus: s.openingStockGrams - required, shortage: Math.max(0, required - s.openingStockGrams) },
    afterUse: { available: afterUse, required, shortage: Math.max(0, required - afterUse), surplus: Math.max(0, afterUse - required) },
    withExtra: { available: afterUse, required: requiredWithExtra, shortage: Math.max(0, requiredWithExtra - afterUse) },
    afterReceipt: { available: afterReceipt, required, surplus: afterReceipt - required, shortage: Math.max(0, required - afterReceipt) },
  };
}
