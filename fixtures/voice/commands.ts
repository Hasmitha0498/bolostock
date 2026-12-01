/**
 * Voice command fixtures: the golden utterances and edge cases, expressed in
 * the frozen VoiceInterpretationV1 contract. They serve three purposes:
 *   1. Satish's package must produce these shapes from the transcripts.
 *   2. The host's contract tests check how each one is handled.
 *   3. The clearly labelled development simulator replays them through the
 *      real validation and ledger. They are never shown as live recognition.
 */
import type { VoiceInterpretation } from "@/packages/contracts/voice";
import { READINESS_SCENARIO as S } from "@/lib/demo/scenario";

type WithoutRequestId<T> = T extends unknown ? Omit<T, "requestId"> : never;

export type VoiceFixture = {
  id: string;
  label: string;
  group: "golden" | "edge";
  interpretation: WithoutRequestId<VoiceInterpretation>;
  /** What the host should do with it. */
  expectHost: string;
};

const base = { schemaVersion: "1.0" as const, locale: "en-IN", issues: [] as VoiceInterpretation["issues"] };
const v11 = { ...base, schemaVersion: "1.1" as const };
const v12 = { ...base, schemaVersion: "1.2" as const };

export const VOICE_FIXTURES: VoiceFixture[] = [
  {
    id: "consume-bleach-218",
    label: "Used bleach for service 218",
    group: "golden",
    interpretation: {
      ...base,
      transcript: S.heroSentence,
      status: "READY",
      intent: "CONSUME",
      lines: [{ spokenProduct: "bleach powder", productId: S.productCode, quantity: S.consumedTodayGrams, unit: "g" }],
      actorName: "Priya",
      serviceReference: "218",
    },
    expectHost: "READY draft. Bleach 120 g → 80 g after confirmation; tomorrow's 2 lightening appointments need 100 g, so about 20 g short.",
  },
  {
    id: "receive-bleach-tin",
    label: "Received a tin of bleach",
    group: "golden",
    interpretation: {
      ...base,
      transcript: "We received one tin of bleach powder.",
      status: "READY",
      intent: "RECEIVE",
      lines: [{ spokenProduct: "bleach powder", productId: S.productCode, quantity: 1, unit: "tin" }],
    },
    expectHost: "READY draft showing 1 tin × 500 g = 500 g. After the bleach entry: 80 g → 580 g, tomorrow covered again.",
  },
  {
    id: "ask-ready-tomorrow",
    label: "Are we ready for tomorrow?",
    group: "golden",
    interpretation: { ...v11, transcript: "Are we ready for tomorrow?", status: "READY", intent: "ASK", lines: [], question: { kind: "TOMORROW_READINESS" } },
    expectHost: "Read-only answer from tomorrow's booked services and the ledger (v1.1).",
  },
  {
    id: "ask-one-more",
    label: "Can we take one more lightening appointment?",
    group: "golden",
    interpretation: {
      ...v11,
      transcript: "Can we take one more lightening appointment tomorrow?",
      status: "READY",
      intent: "ASK",
      lines: [],
      question: { kind: "SERVICE_CAPACITY", serviceType: S.serviceType, count: S.extraAppointmentCount },
    },
    expectHost: "What-if only: after the bleach entry, 150 g needed, 80 g recorded, about 70 g short. Nothing is booked (v1.1).",
  },
  {
    id: "ask-short",
    label: "What are we short of?",
    group: "golden",
    interpretation: { ...v11, transcript: "What are we short of for tomorrow?", status: "READY", intent: "ASK", lines: [], question: { kind: "MATERIAL_SHORTAGE" } },
    expectHost: "Lists tomorrow's shortages from the ledger (v1.1).",
  },
  {
    id: "ask-what-to-do",
    label: "What should I do?",
    group: "golden",
    interpretation: { ...v11, transcript: "What should I do?", status: "READY", intent: "ASK", lines: [], question: { kind: "RECOMMENDED_ACTION" } },
    expectHost: "Plain next steps, from the readiness check or the top Things to do card (v1.1).",
  },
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
    id: "book-colour-tomorrow",
    label: "Book three colour appointments tomorrow",
    group: "golden",
    interpretation: {
      ...v12,
      transcript: "Add three hair-colour bookings tomorrow at 11, 2 and 5.",
      status: "READY",
      intent: "BOOK",
      lines: [],
      bookings: [
        { serviceType: "Colour service", day: "TOMORROW", time: "11:00", spokenTime: "11", meridiem: null },
        { serviceType: "Colour service", day: "TOMORROW", time: "02:00", spokenTime: "2", meridiem: null },
        { serviceType: "Colour service", day: "TOMORROW", time: "05:00", spokenTime: "5", meridiem: null },
      ],
    },
    expectHost: "Review lists three Colour service appointments tomorrow at 11:00 AM, 2:00 PM and 5:00 PM (salon time). Nothing is booked until Confirm (v1.2).",
  },
  {
    id: "cancel-2pm",
    label: "Cancel the 2 PM appointment",
    group: "golden",
    interpretation: {
      ...v12,
      transcript: "Cancel the 2 PM appointment.",
      status: "READY",
      intent: "CANCEL_BOOKING",
      lines: [],
      cancel: { reference: null, time: "02:00", meridiem: "PM", serviceType: null, day: null },
    },
    expectHost: "Review shows the one upcoming booking at 2:00 PM, or says nothing matched. On confirm it is cancelled; stock doesn't change (v1.2).",
  },
  {
    id: "recipe-hair-colour",
    label: "Hair colour needs colour and developer",
    group: "golden",
    interpretation: {
      ...v12,
      transcript: "Hair colour needs 60 g colour and 90 ml developer.",
      status: "READY",
      intent: "SET_RECIPE",
      lines: [],
      recipe: {
        serviceType: "Colour service",
        lines: [
          { spokenProduct: "colour", productId: "p_mocha53", quantity: 60, unit: "g" },
          { spokenProduct: "developer", productId: "p_developer20", quantity: 90, unit: "ml" },
        ],
      },
    },
    expectHost:
      "Review shows Colour service: Mocha 5.3 60 g and Developer 20 vol 90 ml per appointment, each next to its current estimate. The catalogue has one hair colour, so \"colour\" is Mocha 5.3; with several shades it would need choosing. Nothing changes until Confirm; stock never changes (v1.2).",
  },
  {
    id: "undo-last",
    label: "Undo the last stock update",
    group: "golden",
    interpretation: { ...v12, transcript: "Undo the last stock update.", status: "READY", intent: "UNDO", lines: [] },
    expectHost:
      "Review shows the newest stock entry that hasn't been undone, with each product's balance before and after. Confirm adds an undo entry; the original stays in Activity marked Undone. With nothing to undo, says so and changes nothing (v1.2).",
  },
  {
    id: "ask-at-risk-bookings",
    label: "Which bookings are at risk tomorrow?",
    group: "golden",
    interpretation: {
      ...v12,
      transcript: "Which bookings are at risk tomorrow?",
      status: "READY",
      intent: "ASK",
      lines: [],
      question: { kind: "AT_RISK_BOOKINGS", productId: null, period: null },
    },
    expectHost: "Names each of tomorrow's bookings that needs a short product, with its time, reference and the shortfall, from the readiness check. Bookings without estimates are named as not checkable. Read-only (v1.2).",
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
  {
    id: "edge-recipe-missing-amount",
    label: "Recipe without an amount",
    group: "edge",
    interpretation: {
      ...v12,
      transcript: "Hair colour needs colour and 90 ml developer.",
      status: "NEEDS_CLARIFICATION",
      intent: "SET_RECIPE",
      lines: [],
      recipe: {
        serviceType: "Colour service",
        lines: [
          { spokenProduct: "colour", productId: "p_mocha53", quantity: null, unit: null },
          { spokenProduct: "developer", productId: "p_developer20", quantity: 90, unit: "ml" },
        ],
      },
      issues: [{ code: "QUANTITY_MISSING", field: "recipe.lines.0.quantity", message: "No amount was mentioned." }],
    },
    expectHost: "NEEDS_CLARIFICATION: asks how much colour one appointment uses. Nothing is guessed and Confirm is disabled.",
  },
];
