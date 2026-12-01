/**
 * The host's own proposal format. Every input method (voice package,
 * development simulator, manual form, correction form) is converted into a
 * DraftInput and passes through the same `prepareDraft()` validation.
 */
import { z } from "zod";

export const STOCK_INTENTS = ["CONSUME", "RECEIVE", "WASTE", "CORRECT"] as const;
export type StockIntent = (typeof STOCK_INTENTS)[number];

export const INPUT_SOURCES = ["VOICE", "SIMULATOR", "MANUAL"] as const;
export type InputSource = (typeof INPUT_SOURCES)[number];

const quantity = z.union([z.number().finite(), z.string().trim().max(20)]).nullable().optional();
const shortText = z.string().trim().max(200).nullable().optional();

export const draftLineInputSchema = z.object({
  spokenProduct: shortText,
  productId: z.string().trim().max(100).nullable().optional(),
  quantity,
  unit: z.string().trim().max(40).nullable().optional(),
  alternatives: z.array(z.string().max(100)).max(10).optional(),
});

export const draftInputSchema = z.object({
  /** Drafts share one table with plan changes (see lib/plan/types.ts). Missing means a stock entry. */
  kind: z.literal("STOCK").optional(),
  intent: z.enum(STOCK_INTENTS),
  source: z.enum(INPUT_SOURCES),
  transcript: z.string().max(2000).nullable().optional(),
  requestId: z.string().max(200).nullable().optional(),
  /** True when a person changed details on the review screen. */
  edited: z.boolean().optional(),
  actorName: shortText,
  actorId: z.string().trim().max(100).nullable().optional(),
  serviceReference: z.string().trim().max(50).nullable().optional(),
  wasteReason: shortText,
  lines: z.array(draftLineInputSchema).max(20).default([]),
  correction: z
    .object({
      targetTransactionId: z.string().uuid().nullable().optional(),
      targetReference: z.string().trim().max(100).nullable().optional(),
      spokenProduct: shortText,
      productId: z.string().trim().max(100).nullable().optional(),
      oldQuantity: quantity,
      newQuantity: quantity,
      unit: z.string().trim().max(40).nullable().optional(),
    })
    .nullable()
    .optional(),
  /** Warnings passed through from the voice interpretation, shown on review. */
  voiceIssues: z.array(z.object({ code: z.string(), field: z.string().optional(), message: z.string() })).max(30).optional(),
});

export type DraftInput = z.infer<typeof draftInputSchema>;
export type DraftLineInput = z.infer<typeof draftLineInputSchema>;

export type IssueSeverity = "error" | "warning";
export type DraftIssue = {
  code: string;
  severity: IssueSeverity;
  message: string;
  field?: string;
  lineIndex?: number;
};

export type ProductOption = { code: string; name: string; shortName: string; baseUnit: string };

export type DraftLinePreview = {
  index: number;
  spokenProduct: string | null;
  product: (ProductOption & { units: string[]; packUnit: string; packQuantity: string }) | null;
  candidates: ProductOption[];
  enteredQuantity: string | null;
  enteredUnit: string | null;
  baseQuantity: string | null;
  /** e.g. "2 tubes × 100 g = 200 g". Null when no conversion was needed. */
  conversionText: string | null;
  direction: 1 | -1;
  unitCost: string | null;
  lineCost: string | null;
  stockBefore: string | null;
  stockAfter: string | null;
  wasteReason: string | null;
  correctsLineId: string | null;
};

export type CorrectionCandidate = {
  transactionId: string;
  lineId: string;
  summary: string;
  confirmedAt: string;
  currentQuantity: string;
  baseUnit: string;
};

export type CorrectionPreview = {
  targetTransactionId: string | null;
  targetType: string | null;
  targetSummary: string | null;
  targetConfirmedAt: string | null;
  serviceReference: string | null;
  product: ProductOption | null;
  previousQuantity: string | null;
  newQuantity: string | null;
  difference: string | null;
  baseUnit: string | null;
  stockBefore: string | null;
  stockAfter: string | null;
  costBefore: string | null;
  costAfter: string | null;
  candidates: CorrectionCandidate[];
};

export type ValidatedDraft = {
  draftId: string;
  status: "READY" | "NEEDS_CLARIFICATION";
  intent: StockIntent;
  source: InputSource;
  edited: boolean;
  transcript: string | null;
  actor: { code: string; name: string } | null;
  service: { reference: string; employeeName: string | null; currentCost: string; costAfter: string } | null;
  wasteReason: string | null;
  lines: DraftLinePreview[];
  correction: CorrectionPreview | null;
  /** Value of the movement at catalogue cost (product cost for usage and waste). */
  totalCost: string | null;
  issues: DraftIssue[];
  expiresAt: string;
  options: {
    employees: Array<{ code: string; name: string }>;
    services: Array<{ reference: string; employeeName: string | null }>;
    products: Array<ProductOption & { units: string[] }>;
  };
};

export type StockChange = {
  code: string;
  name: string;
  baseUnit: string;
  before: string;
  after: string;
  change: string;
};

export type AlertChange = {
  code: string;
  name: string;
  kind: "ORDER_SOON";
  message: string;
};

export type CommitResult = {
  transactionId: string;
  committedAt: string;
  replayed: boolean;
  intent: StockIntent;
  changes: StockChange[];
  transactionCost: string | null;
  service: { reference: string; costBefore: string; costAfter: string } | null;
  newAlerts: AlertChange[];
  resolvedAlerts: AlertChange[];
  /** Business picture before and after this entry (optional on results saved by older versions). */
  outlook?: {
    thingsToDoBefore: number;
    thingsToDoAfter: number;
    moneyBefore: string;
    moneyAfter: string;
    added: Array<{ id: string; kind: string; label: string; name: string; headline: string; what?: string }>;
    cleared: Array<{ id: string; kind: string; label: string; name: string; headline: string; what?: string }>;
  };
};

/* --------------------------------------------------------------------- undo */

/** Entry types that "undo the last stock update" can reverse. Opening stock and reversals can't be undone. */
export const UNDOABLE_TYPES = ["RECEIVE", "CONSUME", "WASTE", "CORRECT"] as const;

/** An undo shares the drafts table with stock entries and plan changes (`proposal.kind = "UNDO"`). */
export const undoDraftInputSchema = z.object({
  kind: z.literal("UNDO"),
  source: z.enum(["VOICE", "SIMULATOR"]),
  transcript: z.string().max(2000).nullable().optional(),
  requestId: z.string().max(200).nullable().optional(),
  /** The entry chosen when the draft was made. The commit reverses exactly this one. */
  targetTransactionId: z.string().uuid(),
});
export type UndoDraftInput = z.infer<typeof undoDraftInputSchema>;

/** One product of the entry being undone, with its balance now and after the undo. */
export type UndoLinePreview = {
  code: string;
  name: string;
  baseUnit: string;
  /** As entered on the original, e.g. "1 tin". Signed for a correction. */
  entered: string;
  /** Net change the undo makes to this product, in the base unit. */
  change: string;
  before: string;
  after: string;
};

export type UndoDraft = {
  draftId: string;
  kind: "UNDO";
  status: "READY" | "NEEDS_CLARIFICATION";
  source: "VOICE" | "SIMULATOR";
  transcript: string | null;
  target: {
    transactionId: string;
    type: (typeof UNDOABLE_TYPES)[number];
    confirmedAt: string;
    /** e.g. "Received 1 tin of Bleach powder". */
    summary: string;
  };
  lines: UndoLinePreview[];
  issues: DraftIssue[];
  expiresAt: string;
};

export type UndoCommitResult = {
  kind: "UNDO";
  /** The new REVERSE entry. */
  transactionId: string;
  reversedTransactionId: string;
  committedAt: string;
  replayed: boolean;
  summary: string;
  changes: StockChange[];
};
