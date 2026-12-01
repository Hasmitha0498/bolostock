/**
 * Plan-change drafts (book and cancel appointments by voice). They share the
 * stock drafts' table, expiry, review screen and confirm step; `proposal.kind`
 * tells them apart. Stock drafts saved before `kind` existed count as "STOCK".
 */
import { z } from "zod";
import type { DraftIssue } from "@/lib/ledger/types";

export const PLAN_DRAFT_KINDS = ["BOOK", "CANCEL_BOOKING"] as const;
export type PlanDraftKind = (typeof PLAN_DRAFT_KINDS)[number];
export type DraftKind = "STOCK" | PlanDraftKind;

/** Which kind of draft a stored proposal is. A missing kind is a stock entry. */
export function draftKind(proposal: unknown): DraftKind {
  const kind = proposal && typeof proposal === "object" ? (proposal as { kind?: unknown }).kind : undefined;
  return kind === "BOOK" || kind === "CANCEL_BOOKING" ? kind : "STOCK";
}

const planSource = z.enum(["VOICE", "SIMULATOR"]);
const shortText = z.string().trim().max(80).nullable().optional();
const meridiem = z.enum(["AM", "PM"]).nullable().optional();
const voiceIssues = z.array(z.object({ code: z.string(), field: z.string().optional(), message: z.string() })).max(30).optional();

export const bookingDraftInputSchema = z.object({
  kind: z.literal("BOOK"),
  source: planSource,
  transcript: z.string().max(2000).nullable().optional(),
  requestId: z.string().max(200).nullable().optional(),
  bookings: z
    .array(
      z.object({
        serviceType: z.string().trim().max(80),
        /** "TODAY", "TOMORROW", an ISO date, or null when no day was said. */
        day: shortText,
        /** "HH:MM" as heard. */
        time: shortText,
        meridiem,
        spokenTime: shortText,
      }),
    )
    .max(20),
  voiceIssues,
});

export const cancelDraftInputSchema = z.object({
  kind: z.literal("CANCEL_BOOKING"),
  source: planSource,
  transcript: z.string().max(2000).nullable().optional(),
  requestId: z.string().max(200).nullable().optional(),
  cancel: z.object({ reference: shortText, time: shortText, meridiem, serviceType: shortText, day: shortText }),
  voiceIssues,
});

export const planDraftInputSchema = z.discriminatedUnion("kind", [bookingDraftInputSchema, cancelDraftInputSchema]);

export type BookingDraftInput = z.infer<typeof bookingDraftInputSchema>;
export type CancelDraftInput = z.infer<typeof cancelDraftInputSchema>;
export type PlanDraftInput = z.infer<typeof planDraftInputSchema>;

export type PlanAppointment = {
  index: number;
  /** The salon's own name for the service type when it was recognised, else the words heard. */
  serviceType: string;
  /** Exact start time (ISO), resolved in salon time when the draft was made. Null when it couldn't be. */
  at: string | null;
  spokenTime: string | null;
  /** Existing booking (cancel only). */
  reference: string | null;
};

export type PlanDraft = {
  draftId: string;
  kind: PlanDraftKind;
  status: "READY" | "NEEDS_CLARIFICATION";
  source: "VOICE" | "SIMULATOR";
  transcript: string | null;
  /** BOOK: the appointments to add. CANCEL_BOOKING: the one to cancel, or every match when it isn't clear. */
  appointments: PlanAppointment[];
  issues: DraftIssue[];
  expiresAt: string;
};

export type PlanCommitResult = {
  kind: PlanDraftKind;
  committedAt: string;
  replayed: boolean;
  appointments: Array<{ reference: string; serviceType: string; at: string }>;
};
