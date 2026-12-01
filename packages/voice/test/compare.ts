/**
 * Compares the fields that matter for the host: status, intent, each line's
 * product, quantity and unit, person, service, waste reason, correction,
 * question, bookings, cancel and recipe, and the set of issue codes. Absent and null count as equal.
 * Free text (spokenProduct, messages) is not compared.
 */
import type { VoiceInterpretation } from "../../contracts/voice";

const norm = (v: unknown) => (v === undefined || v === "" ? null : v);
const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : norm(v));

export function compareInterpretation(got: VoiceInterpretation, want: Partial<VoiceInterpretation>): string[] {
  const diffs: string[] = [];
  const check = (label: string, a: unknown, b: unknown) => {
    if (JSON.stringify(norm(a)) !== JSON.stringify(norm(b))) diffs.push(`${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
  };
  if (want.schemaVersion) check("schemaVersion", got.schemaVersion, want.schemaVersion);
  check("status", got.status, want.status);
  check("intent", got.intent, want.intent);
  const wantLines = want.lines ?? [];
  check("lines.length", got.lines.length, wantLines.length);
  const checkLines = (label: string, gotLines: VoiceInterpretation["lines"], want: VoiceInterpretation["lines"]) =>
    want.forEach((w, i) => {
      const g = gotLines[i];
      if (!g) return;
      check(`${label}.${i}.productId`, g.productId, w.productId);
      check(`${label}.${i}.quantity`, g.quantity, w.quantity);
      check(`${label}.${i}.unit`, g.unit, w.unit);
      check(`${label}.${i}.alternatives`, [...(g.alternatives ?? [])].sort(), [...(w.alternatives ?? [])].sort());
    });
  checkLines("lines", got.lines, wantLines);
  check("actorName", lower(got.actorName), lower(want.actorName));
  check("serviceReference", got.serviceReference, want.serviceReference);
  check("wasteReason", lower(got.wasteReason), lower(want.wasteReason));
  if (want.correction || got.correction) {
    const g = got.correction ?? {};
    const w = want.correction ?? {};
    check("correction.targetReference", g.targetReference, w.targetReference);
    check("correction.oldQuantity", g.oldQuantity, w.oldQuantity);
    check("correction.newQuantity", g.newQuantity, w.newQuantity);
    check("correction.unit", g.unit, w.unit);
    check("correction.spokenProduct", lower(g.spokenProduct), lower(w.spokenProduct));
  }
  if (want.question || got.question) {
    check("question.kind", got.question?.kind, want.question?.kind);
    check("question.productId", got.question?.productId, want.question?.productId);
    check("question.period", got.question?.period, want.question?.period);
    const extra = (q: VoiceInterpretation["question"], k: "serviceType" | "count") => (q && k in q ? (q as Record<string, unknown>)[k] : null);
    check("question.serviceType", extra(got.question, "serviceType"), extra(want.question, "serviceType"));
    check("question.count", extra(got.question, "count"), extra(want.question, "count"));
  }
  const bookings = (v: Partial<VoiceInterpretation>) => ("bookings" in v ? (v.bookings ?? []) : []);
  check("bookings.length", bookings(got).length, bookings(want).length);
  bookings(want).forEach((w, i) => {
    const g = bookings(got)[i];
    if (!g) return;
    check(`bookings.${i}.serviceType`, g.serviceType, w.serviceType);
    check(`bookings.${i}.day`, g.day, w.day);
    check(`bookings.${i}.time`, g.time, w.time);
    check(`bookings.${i}.meridiem`, g.meridiem ?? null, w.meridiem ?? null);
  });
  const cancel = (v: Partial<VoiceInterpretation>) => ("cancel" in v ? v.cancel : undefined);
  if (cancel(want) || cancel(got)) {
    const g = cancel(got) ?? {};
    const w = cancel(want) ?? {};
    for (const k of ["reference", "time", "meridiem", "serviceType", "day"] as const) check(`cancel.${k}`, g[k] ?? null, w[k] ?? null);
  }
  const recipe = (v: Partial<VoiceInterpretation>) => ("recipe" in v ? v.recipe : undefined);
  if (recipe(want) || recipe(got)) {
    const g = recipe(got) ?? { serviceType: null, lines: [] };
    const w = recipe(want) ?? { serviceType: null, lines: [] };
    check("recipe.serviceType", g.serviceType, w.serviceType);
    check("recipe.lines.length", g.lines.length, w.lines.length);
    checkLines("recipe.lines", g.lines, w.lines);
  }
  check("issue codes", got.issues.map((i) => i.code).sort(), (want.issues ?? []).map((i) => i.code).sort());
  return diffs;
}
