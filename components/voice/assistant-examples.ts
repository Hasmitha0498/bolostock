import { READINESS_SCENARIO as S } from "@/lib/demo/scenario";

/**
 * One example per thing BoloStock can do. Tapping one only fills in the sentence;
 * the visitor still sends it (or says it) themselves.
 */
export const ASSISTANT_EXAMPLES = [
  { id: "book", label: "Add bookings", sentence: "Add three hair colour appointments tomorrow at 11, 2 and 5." },
  { id: "ready", label: "Check tomorrow", sentence: "Are we ready for tomorrow?" },
  { id: "used", label: "Record use", sentence: S.heroSentence },
  { id: "at-risk", label: "Spot shortages", sentence: "Which bookings are at risk tomorrow?" },
  { id: "order", label: "Plan purchases", sentence: "What should I order?" },
  { id: "what-if", label: "What-if", sentence: "Can we take one more lightening appointment tomorrow?" },
  { id: "received", label: "Stock arrived", sentence: "We received one tin of bleach powder." },
  { id: "cancel", label: "Change a booking", sentence: "Cancel the 2 PM appointment." },
  { id: "recipe", label: "Set what a service uses", sentence: "Hair colour needs 60 grams of colour and 90 ml of developer." },
  { id: "undo", label: "Undo", sentence: "Undo the last stock update." },
  { id: "history", label: "History", sentence: "What changed today?" },
] as const;
