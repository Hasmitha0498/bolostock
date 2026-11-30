/**
 * Compares the fields that matter for the host: status, intent, each line's
 * product, quantity and unit, person, service, waste reason, correction and
 * question, and the set of issue codes. Absent and null count as equal.
 * Free text (spokenProduct, messages) is not compared.
 */
import type { VoiceInterpretationV1 } from "../../contracts/voice";

const norm = (v: unknown) => (v === undefined || v === "" ? null : v);
const lower = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : norm(v));

export function compareInterpretation(got: VoiceInterpretationV1, want: Partial<VoiceInterpretationV1>): string[] {
  const diffs: string[] = [];
  const check = (label: string, a: unknown, b: unknown) => {
    if (JSON.stringify(norm(a)) !== JSON.stringify(norm(b))) diffs.push(`${label}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
  };
  check("status", got.status, want.status);
  check("intent", got.intent, want.intent);
  const wantLines = want.lines ?? [];
  check("lines.length", got.lines.length, wantLines.length);
  wantLines.forEach((w, i) => {
    const g = got.lines[i];
    if (!g) return;
    check(`lines.${i}.productId`, g.productId, w.productId);
    check(`lines.${i}.quantity`, g.quantity, w.quantity);
    check(`lines.${i}.unit`, g.unit, w.unit);
    check(`lines.${i}.alternatives`, [...(g.alternatives ?? [])].sort(), [...(w.alternatives ?? [])].sort());
  });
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
  }
  check("issue codes", got.issues.map((i) => i.code).sort(), (want.issues ?? []).map((i) => i.code).sort());
  return diffs;
}
