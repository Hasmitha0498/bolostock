// Runs the canonical readiness scenario through a BoloStock server's real API and saves the
// results, so the Excel workbook can be checked against what the app actually calculates.
// Usage: node scripts/capture-readiness-results.mjs [baseUrl]   (default: the live site)
import { writeFileSync } from "node:fs";
const B = process.argv[2] ?? "https://bolostock.vercel.app";
let cookie = "";
async function call(path, body) {
  const r = await fetch(B + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  const j = await r.json();
  if (!j.ok) throw new Error(`${path}: ${JSON.stringify(j.error)}`);
  return j.data;
}
const pick = (r) => {
  const l = r.lines.find((x) => x.productCode === "p_bleach");
  return { status: r.status, required: Number(l.required), available: Number(l.available), shortage: Number(l.shortage), surplus: Number(l.surplus) };
};
await call("/api/demo/reset", {});
const before = pick(await call("/api/readiness"));
const d = await call("/api/drafts/validate", { intent: "CONSUME", source: "MANUAL", actorId: "e_priya", serviceReference: "218", lines: [{ productId: "p_bleach", quantity: "40", unit: "g" }] });
await call("/api/transactions/commit", { draftId: d.draftId, idempotencyKey: `capture-use-${Date.now()}` });
const afterUse = pick(await call("/api/readiness"));
const withExtra = pick(await call("/api/readiness?extra=1&serviceType=Lightening"));
const t = await call("/api/drafts/validate", { intent: "RECEIVE", source: "MANUAL", lines: [{ productId: "p_bleach", quantity: "1", unit: "tin" }] });
await call("/api/transactions/commit", { draftId: t.draftId, idempotencyKey: `capture-tin-${Date.now()}` });
const afterReceipt = pick(await call("/api/readiness"));
await call("/api/demo/reset", {});
const out = { source: B, capturedAt: new Date().toISOString(), before, afterUse, withExtra, afterReceipt };
writeFileSync("fixtures/readiness-app-results.json", JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 1));
