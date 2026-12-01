/**
 * Plan-change drafts (book and cancel appointments, set a service's recipe by voice). They share the
 * stock drafts' table, expiry, review screen and confirm step; `proposal.kind`
 * tells them apart. Stock drafts saved before `kind` existed count as "STOCK".
 */
import { z } from "zod";
import { draftLineInputSchema, type DraftIssue, type ProductOption } from "@/lib/ledger/types";

export const PLAN_DRAFT_KINDS = ["BOOK", "CANCEL_BOOKING", "SET_RECIPE"] as const;
export type PlanDraftKind = (typeof PLAN_DRAFT_KINDS)[number];
export type DraftKind = "STOCK" | "UNDO" | PlanDraftKind;

/** Which kind of draft a stored proposal is. A missing kind is a stock entry. Undo drafts live in lib/ledger/reverse.ts. */
export function draftKind(proposal: unknown): DraftKind {
  const kind = proposal && typeof proposal === "object" ? (proposal as { kind?: unknown }).kind : undefined;
  if (kind === "UNDO") return "UNDO";
  return (PLAN_DRAFT_KINDS as readonly unknown[]).includes(kind) ? (kind as PlanDraftKind) : "STOCK";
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

export const recipeDraftInputSchema = z.object({
  kind: z.literal("SET_RECIPE"),
  source: planSource,
  transcript: z.string().max(2000).nullable().optional(),
  requestId: z.string().max(200).nullable().optional(),
  /** Per-appointment amounts for one service type, as spoken. Products not listed keep their estimates. */
  recipe: z.object({ serviceType: z.string().trim().max(80), lines: z.array(draftLineInputSchema).max(20) }),
  voiceIssues,
});

export const planDraftInputSchema = z.discriminatedUnion("kind", [bookingDraftInputSchema, cancelDraftInputSchema, recipeDraftInputSchema]);

export type BookingDraftInput = z.infer<typeof bookingDraftInputSchema>;
export type CancelDraftInput = z.infer<typeof cancelDraftInputSchema>;
export type RecipeDraftInput = z.infer<typeof recipeDraftInputSchema>;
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

export type RecipeLinePreview = {
  index: number;
  spokenProduct: string | null;
  product: ProductOption | null;
  /** Products to choose from when the spoken one isn't clear. */
  candidates: ProductOption[];
  enteredQuantity: string | null;
  enteredUnit: string | null;
  /** New amount per appointment, in the product's base unit. */
  quantity: string | null;
  /** e.g. "1 tube × 100 g = 100 g". Null when no conversion was needed. */
  conversionText: string | null;
  /** The current estimate, in the base unit. Null when the service doesn't use this product yet. */
  previous: string | null;
};

export type RecipePreview = {
  /** The salon's own name for the service type when it was recognised, else the words heard. */
  serviceType: string;
  /** True when the salon has no estimates for this service type yet: confirming adds it. */
  newServiceType: boolean;
  lines: RecipeLinePreview[];
  /** Products this service already uses that weren't mentioned. They keep their estimates. */
  kept: Array<ProductOption & { quantity: string }>;
};

/** One recipe's estimates as stored in `plan_changes.before` / `after` (voice and Plan screen alike). */
export type RecipeAudit = {
  serviceType: string;
  products: Array<{ productCode: string; productName: string; baseUnit: string; quantity: string | null }>;
};

export type PlanDraft = {
  draftId: string;
  kind: PlanDraftKind;
  status: "READY" | "NEEDS_CLARIFICATION";
  source: "VOICE" | "SIMULATOR";
  transcript: string | null;
  /** BOOK: the appointments to add. CANCEL_BOOKING: the one to cancel, or every match when it isn't clear. */
  appointments: PlanAppointment[];
  /** SET_RECIPE only. */
  recipe?: RecipePreview;
  issues: DraftIssue[];
  expiresAt: string;
};

export type PlanCommitResult = {
  kind: PlanDraftKind;
  committedAt: string;
  replayed: boolean;
  appointments: Array<{ reference: string; serviceType: string; at: string }>;
  /** SET_RECIPE only: each estimate that was set, with its value before. */
  recipe?: {
    serviceType: string;
    newServiceType: boolean;
    lines: Array<{ productCode: string; productName: string; baseUnit: string; before: string | null; after: string }>;
  };
};
