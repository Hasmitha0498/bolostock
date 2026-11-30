/**
 * The three guided examples on Make an entry. When voice is on they are things to say;
 * when it is off they fill in the typed form. Either way the entry is checked and
 * confirmed by the person before anything is saved.
 */
import type { DraftInput } from "@/lib/ledger/types";

export type EntryExample = {
  id: "used" | "received" | "wasted";
  sentence: string;
  /** The everyday situation this example shows, in one short line. */
  situation: string;
  input: Omit<DraftInput, "source">;
};

export const ENTRY_EXAMPLES: EntryExample[] = [
  {
    id: "used",
    sentence: "Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218.",
    situation: "After a colour service: two products in one sentence, cost added to the service",
    input: {
      intent: "CONSUME",
      actorId: "e_priya",
      serviceReference: "218",
      lines: [
        { productId: "p_mocha53", quantity: "40", unit: "g" },
        { productId: "p_developer20", quantity: "60", unit: "ml" },
      ],
    },
  },
  {
    id: "received",
    sentence: "We received two tubes of Mocha 5.3.",
    situation: "A delivery arrives: packs turned into grams for you",
    input: { intent: "RECEIVE", lines: [{ productId: "p_mocha53", quantity: "2", unit: "tube" }] },
  },
  {
    id: "wasted",
    sentence: "We threw away 50 ml of toner because it spilled.",
    situation: "Something goes wrong: the loss is recorded with its reason and cost",
    input: { intent: "WASTE", wasteReason: "Spilled", lines: [{ productId: "p_toner", quantity: "50", unit: "ml" }] },
  },
];
