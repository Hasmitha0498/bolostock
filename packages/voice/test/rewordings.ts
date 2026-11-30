/**
 * Natural rewordings of the golden commands, including the way speech-to-text
 * tends to write them (spelled numbers, no punctuation, small mishearings).
 * Expected values follow the same rules as fixtures/voice/voice-fixtures.json.
 */
import type { VoiceInterpretationV1_1 } from "../../contracts/voice";

type Expected = Partial<VoiceInterpretationV1_1> & Pick<VoiceInterpretationV1_1, "status" | "intent" | "lines" | "issues">;

const consume218: Expected = {
  status: "READY",
  intent: "CONSUME",
  lines: [
    { spokenProduct: "Mocha", productId: "p_mocha53", quantity: 40, unit: "g" },
    { spokenProduct: "developer", productId: "p_developer20", quantity: 60, unit: "ml" },
  ],
  actorName: "Priya",
  serviceReference: "218",
  issues: [],
};

export const REWORDINGS: Array<{ id: string; transcript: string; expected: Expected }> = [
  { id: "re-consume-words", transcript: "priya used forty grams of mocha five point three and sixty ml of developer for service two one eight", expected: consume218 },
  { id: "re-consume-order", transcript: "For service 218 Priya took 40 g Mocha 5.3 and 60 millilitres developer", expected: consume218 },
  {
    id: "re-receive-got",
    transcript: "we got two tubes of mocha today",
    expected: { status: "READY", intent: "RECEIVE", lines: [{ spokenProduct: "mocha", productId: "p_mocha53", quantity: 2, unit: "tube" }], issues: [] },
  },
  {
    id: "re-waste-dropped",
    transcript: "Meera spilled 50 ml of toner",
    expected: { status: "READY", intent: "WASTE", lines: [{ spokenProduct: "toner", productId: "p_toner", quantity: 50, unit: "ml" }], actorName: "Meera", wasteReason: "Spilled", issues: [] },
  },
  {
    id: "re-correct-actually",
    transcript: "service 218 developer was actually 50 ml not 60",
    expected: {
      status: "READY",
      intent: "CORRECT",
      lines: [],
      serviceReference: "218",
      correction: { targetReference: "218", spokenProduct: "developer", oldQuantity: 60, newQuantity: 50, unit: "ml" },
      issues: [],
    },
  },
  {
    id: "re-ask-running-low",
    transcript: "what's running low",
    expected: { status: "READY", intent: "ASK", lines: [], question: { kind: "LOW_STOCK", productId: null, period: null }, issues: [] },
  },
  {
    id: "re-ask-wasted",
    transcript: "what was wasted this week",
    expected: { status: "READY", intent: "ASK", lines: [], question: { kind: "WASTE_SUMMARY", productId: null, period: "THIS_WEEK" }, issues: [] },
  },
  {
    id: "re-similar-shade",
    transcript: "Ananya used 30 grams of Mocha 5.35",
    expected: {
      status: "NEEDS_CLARIFICATION",
      intent: "CONSUME",
      lines: [{ spokenProduct: "Mocha 5.35", productId: null, quantity: 30, unit: "g" }],
      actorName: "Ananya",
      issues: [{ code: "PRODUCT_UNKNOWN", message: "" }],
    },
  },
  // Phrasings from the demo video (bleach hero, tomorrow's readiness, what-if, delivery).
  {
    id: "re-video-bleach-words",
    transcript: "priya used forty grams of bleach powder for service two one eight",
    expected: { status: "READY", intent: "CONSUME", lines: [{ spokenProduct: "bleach powder", productId: "p_bleach", quantity: 40, unit: "g" }], actorName: "Priya", serviceReference: "218", issues: [] },
  },
  {
    id: "re-video-tin",
    transcript: "we got a tin of bleach",
    expected: { status: "READY", intent: "RECEIVE", lines: [{ spokenProduct: "bleach", productId: "p_bleach", quantity: 1, unit: "tin" }], issues: [] },
  },
  {
    id: "re-video-ready",
    transcript: "are we all set for tomorrow",
    expected: { schemaVersion: "1.1", status: "READY", intent: "ASK", lines: [], question: { kind: "TOMORROW_READINESS", productId: null, period: null }, issues: [] },
  },
  {
    id: "re-video-one-more",
    transcript: "can we fit one more lightning tomorrow",
    expected: { schemaVersion: "1.1", status: "READY", intent: "ASK", lines: [], question: { kind: "SERVICE_CAPACITY", productId: null, period: null, serviceType: "Lightening", count: 1 }, issues: [] },
  },
  {
    id: "re-video-what-now",
    transcript: "what do I do now",
    expected: { schemaVersion: "1.1", status: "READY", intent: "ASK", lines: [], question: { kind: "RECOMMENDED_ACTION", productId: null, period: null }, issues: [] },
  },
  {
    id: "re-video-short",
    transcript: "what will we run out of tomorrow",
    expected: { schemaVersion: "1.1", status: "READY", intent: "ASK", lines: [], question: { kind: "MATERIAL_SHORTAGE", productId: null, period: null }, issues: [] },
  },
];
