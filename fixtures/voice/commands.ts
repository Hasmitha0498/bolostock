/**
 * Voice command fixtures: the golden utterances and edge cases, expressed in
 * the frozen VoiceInterpretationV1 contract. They serve three purposes:
 *   1. Satish's package must produce these shapes from the transcripts.
 *   2. The host's contract tests check how each one is handled.
 *   3. The clearly labelled development simulator replays them through the
 *      real validation and ledger. They are never shown as live recognition.
 */
import type { VoiceInterpretationV1 } from "@/packages/contracts/voice";

export type VoiceFixture = {
  id: string;
  label: string;
  group: "golden" | "edge";
  interpretation: Omit<VoiceInterpretationV1, "requestId">;
  /** What the host should do with it. */
  expectHost: string;
};

const base = { schemaVersion: "1.0" as const, locale: "en-IN", issues: [] as VoiceInterpretationV1["issues"] };

export const VOICE_FIXTURES: VoiceFixture[] = [
  {
    id: "consume-service-218",
    label: "Used for service 218",
    group: "golden",
    interpretation: {
      ...base,
      transcript: "Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218.",
      status: "READY",
      intent: "CONSUME",
      lines: [
        { spokenProduct: "Mocha 5.3", productId: "p_mocha53", quantity: 40, unit: "g" },
        { spokenProduct: "developer", productId: "p_developer20", quantity: 60, unit: "ml" },
      ],
      actorName: "Priya",
      serviceReference: "218",
    },
    expectHost: "READY draft, two lines, product cost ₹414. Mocha 830 g → 790 g after confirmation.",
  },
  {
    id: "receive-two-tubes",
    label: "Received two tubes",
    group: "golden",
    interpretation: {
      ...base,
      transcript: "We received two tubes of Mocha 5.3.",
      status: "READY",
      intent: "RECEIVE",
      lines: [{ spokenProduct: "Mocha 5.3", productId: "p_mocha53", quantity: 2, unit: "tube" }],
    },
    expectHost: "READY draft showing 2 tubes × 100 g = 200 g.",
  },
  {
    id: "waste-toner-spill",
    label: "Threw away toner",
    group: "golden",
    interpretation: {
      ...base,
      transcript: "We threw away 50 ml of toner because it spilled.",
      status: "READY",
      intent: "WASTE",
      lines: [{ spokenProduct: "toner", productId: "p_toner", quantity: 50, unit: "ml" }],
      wasteReason: "Spilled",
    },
    expectHost: "READY draft, waste reason Spilled, value ₹100.",
  },
  {
    id: "correct-developer-218",
    label: "Correct developer on service 218",
    group: "golden",
    interpretation: {
      ...base,
      transcript: "On service 218, change developer from 60 to 50 ml.",
      status: "READY",
      intent: "CORRECT",
      lines: [],
      serviceReference: "218",
      correction: { targetReference: "218", spokenProduct: "developer", oldQuantity: 60, newQuantity: 50, unit: "ml" },
    },
    expectHost: "After the usage entry is saved: READY correction, developer +10 ml, service cost ₹414 → ₹405.",
  },
  {
    id: "ask-what-to-order",
    label: "What should I order?",
    group: "golden",
    interpretation: {
      ...base,
      transcript: "What should I order?",
      status: "READY",
      intent: "ASK",
      lines: [],
      question: { kind: "LOW_STOCK", productId: null, period: null },
    },
    expectHost: "Answer from the live ledger listing products below their reorder point.",
  },
  {
    id: "ask-mocha-left",
    label: "How much Mocha 5.3 is left?",
    group: "golden",
    interpretation: {
      ...base,
      transcript: "How much Mocha 5.3 is left?",
      status: "READY",
      intent: "ASK",
      lines: [],
      question: { kind: "CURRENT_STOCK", productId: "p_mocha53", period: null },
    },
    expectHost: "Answer with the current recorded Mocha balance.",
  },
  {
    id: "ask-cost-this-week",
    label: "Which products cost the most this week?",
    group: "golden",
    interpretation: {
      ...base,
      transcript: "Which products cost the most this week?",
      status: "READY",
      intent: "ASK",
      lines: [],
      question: { kind: "USAGE_COST", productId: null, period: "THIS_WEEK" },
    },
    expectHost: "Ranked recorded product cost for the last 7 days.",
  },
  {
    id: "edge-missing-product",
    label: "Missing product",
    group: "edge",
    interpretation: {
      ...base,
      transcript: "Priya used 40 grams for service 218.",
      status: "NEEDS_CLARIFICATION",
      intent: "CONSUME",
      lines: [{ spokenProduct: "", productId: null, quantity: 40, unit: "g" }],
      actorName: "Priya",
      serviceReference: "218",
      issues: [{ code: "PRODUCT_MISSING", field: "lines.0.productId", message: "No product was mentioned." }],
    },
    expectHost: "NEEDS_CLARIFICATION: asks which product. Confirm is disabled.",
  },
  {
    id: "edge-missing-quantity",
    label: "Missing quantity",
    group: "edge",
    interpretation: {
      ...base,
      transcript: "We used some developer for service 218.",
      status: "NEEDS_CLARIFICATION",
      intent: "CONSUME",
      lines: [{ spokenProduct: "developer", productId: "p_developer20", quantity: null, unit: null }],
      serviceReference: "218",
      issues: [{ code: "QUANTITY_MISSING", field: "lines.0.quantity", message: "No amount was mentioned." }],
    },
    expectHost: "NEEDS_CLARIFICATION: asks how much. Nothing is guessed.",
  },
  {
    id: "edge-ambiguous-product",
    label: "Similar product names",
    group: "edge",
    interpretation: {
      ...base,
      transcript: "Rahul used 30 grams of the cream.",
      status: "NEEDS_CLARIFICATION",
      intent: "CONSUME",
      lines: [{ spokenProduct: "the cream", productId: null, quantity: 30, unit: "g", alternatives: ["p_keratin", "p_gel"] }],
      actorName: "Rahul",
      issues: [{ code: "PRODUCT_AMBIGUOUS", field: "lines.0.productId", message: "Could be Keratin mask or Styling gel." }],
    },
    expectHost: "NEEDS_CLARIFICATION: shows Keratin mask and Styling gel to choose from.",
  },
  {
    id: "edge-unsupported-unit",
    label: "Unit that doesn't fit",
    group: "edge",
    interpretation: {
      ...base,
      transcript: "Ananya used 40 grams of developer.",
      status: "READY",
      intent: "CONSUME",
      lines: [{ spokenProduct: "developer", productId: "p_developer20", quantity: 40, unit: "g" }],
      actorName: "Ananya",
    },
    expectHost: "NEEDS_CLARIFICATION: developer is measured in ml or bottles, never grams.",
  },
  {
    id: "edge-unknown-employee",
    label: "Unknown team member",
    group: "edge",
    interpretation: {
      ...base,
      transcript: "Kavya used 20 grams of bleach.",
      status: "READY",
      intent: "CONSUME",
      lines: [{ spokenProduct: "bleach", productId: "p_bleach", quantity: 20, unit: "g" }],
      actorName: "Kavya",
    },
    expectHost: "NEEDS_CLARIFICATION: no team member called Kavya.",
  },
  {
    id: "edge-unknown-service",
    label: "Unknown service",
    group: "edge",
    interpretation: {
      ...base,
      transcript: "Priya used 20 grams of Mocha 5.3 for service 999.",
      status: "READY",
      intent: "CONSUME",
      lines: [{ spokenProduct: "Mocha 5.3", productId: "p_mocha53", quantity: 20, unit: "g" }],
      actorName: "Priya",
      serviceReference: "999",
    },
    expectHost: "NEEDS_CLARIFICATION: service 999 does not exist.",
  },
  {
    id: "edge-correction-no-target",
    label: "Correction without a clear entry",
    group: "edge",
    interpretation: {
      ...base,
      transcript: "Change the developer to 50 ml.",
      status: "NEEDS_CLARIFICATION",
      intent: "CORRECT",
      lines: [],
      correction: { targetReference: null, spokenProduct: "developer", oldQuantity: null, newQuantity: 50, unit: "ml" },
      issues: [{ code: "CORRECTION_TARGET_MISSING", field: "correction.targetReference", message: "No service or entry was mentioned." }],
    },
    expectHost: "NEEDS_CLARIFICATION: asks which entry to correct.",
  },
  {
    id: "edge-unsupported-question",
    label: "Question we can't answer",
    group: "edge",
    interpretation: {
      ...base,
      transcript: "What will the weather be tomorrow?",
      status: "UNSUPPORTED",
      intent: "UNKNOWN",
      lines: [],
      issues: [{ code: "UNSUPPORTED_REQUEST", message: "Not a stock entry or stock question." }],
    },
    expectHost: "Explains what BoloStock can answer and shows example questions.",
  },
];
