/**
 * BoloStock voice integration contract, version 1.0.
 *
 * FROZEN. Shared between the BoloStock website (host) and Satish's voice
 * package (`packages/voice`). Do not change these types without explicit
 * agreement from both owners. The runtime schema that mirrors them lives in
 * `./voice-schema.ts`.
 *
 * Rules (from the Split Development PRD, section 10):
 * - The voice module proposes. The host validates, confirms, saves and calculates.
 * - No stock, price, cost, alert or forecast fields belong in this contract.
 * - `productId` is only set when the spoken product safely matches the supplied
 *   catalogue context. Ambiguous matches return `alternatives` instead.
 * - "READY" from voice never means "ledger safe". The host re-checks everything.
 */

export type VoiceIntent =
  | "CONSUME"
  | "RECEIVE"
  | "WASTE"
  | "CORRECT"
  | "ASK"
  | "UNKNOWN";

export type VoiceStatus =
  | "READY"
  | "NEEDS_CLARIFICATION"
  | "UNSUPPORTED";

export type VoiceLineV1 = {
  spokenProduct: string;
  productId: string | null;
  quantity: number | null;
  unit: string | null;
  alternatives?: string[];
};

export type VoiceInterpretationV1 = {
  schemaVersion: "1.0";
  requestId: string;
  transcript: string;
  locale: string;
  status: VoiceStatus;
  intent: VoiceIntent;
  lines: VoiceLineV1[];
  actorName?: string | null;
  serviceReference?: string | null;
  wasteReason?: string | null;
  correction?: {
    targetReference?: string | null;
    spokenProduct?: string | null;
    oldQuantity?: number | null;
    newQuantity?: number | null;
    unit?: string | null;
  };
  question?: {
    kind:
      | "LOW_STOCK"
      | "CURRENT_STOCK"
      | "USAGE_COST"
      | "WASTE_SUMMARY"
      | "RECENT_ACTIVITY";
    productId?: string | null;
    period?: "TODAY" | "THIS_WEEK" | "LAST_30_DAYS" | null;
  };
  issues: Array<{
    code: string;
    field?: string;
    message: string;
  }>;
};

export type VoiceQuestionKind = NonNullable<VoiceInterpretationV1["question"]>["kind"];
export type VoiceQuestionPeriod = NonNullable<NonNullable<VoiceInterpretationV1["question"]>["period"]>;

/* ------------------------------------------------------------------------ */
/* v1.1 (backward-compatible extension, 30 Nov 2026)                          */
/* Adds tomorrow's readiness questions. Everything else is identical to v1.0, */
/* and every v1.0 message is still accepted unchanged.                        */
/*   - question.kind may also be TOMORROW_READINESS, SERVICE_CAPACITY,        */
/*     MATERIAL_SHORTAGE or RECOMMENDED_ACTION                                */
/*   - question.serviceType (e.g. "Lightening") and question.count (whole     */
/*     number of extra appointments) are optional, for SERVICE_CAPACITY       */
/* Readiness questions are read-only: they never change stock or bookings.    */
/* ------------------------------------------------------------------------ */

export type VoiceQuestionKindV1_1 =
  | VoiceQuestionKind
  | "TOMORROW_READINESS"
  | "SERVICE_CAPACITY"
  | "MATERIAL_SHORTAGE"
  | "RECOMMENDED_ACTION";

export type VoiceInterpretationV1_1 = Omit<VoiceInterpretationV1, "schemaVersion" | "question"> & {
  schemaVersion: "1.1";
  question?: {
    kind: VoiceQuestionKindV1_1;
    productId?: string | null;
    period?: VoiceQuestionPeriod | null;
    serviceType?: string | null;
    count?: number | null;
  };
};

/* ------------------------------------------------------------------------ */
/* v1.2 (backward-compatible extension, 1 Dec 2026)                           */
/* Adds plan changes and undo by voice. Every v1.0 and v1.1 message is still  */
/* accepted unchanged.                                                        */
/*   - intent may also be BOOK, CANCEL_BOOKING, SET_RECIPE or UNDO            */
/*   - question.kind may also be AT_RISK_BOOKINGS (read-only)                 */
/*   - bookings[] (BOOK): one entry per appointment. `time` is the hour and   */
/*     minute as heard ("2" -> "02:00"); `meridiem` only when am/pm was       */
/*     spoken. The host resolves the real date and time in salon time.        */
/*   - cancel (CANCEL_BOOKING): whatever identifies the appointment           */
/*   - recipe (SET_RECIPE): per-appointment amounts for one service type      */
/* Like every other intent, these only propose: the host reviews, confirms   */
/* and saves.                                                                 */
/* ------------------------------------------------------------------------ */

export type VoiceIntentV1_2 = VoiceIntent | "BOOK" | "CANCEL_BOOKING" | "SET_RECIPE" | "UNDO";

export type VoiceQuestionKindV1_2 = VoiceQuestionKindV1_1 | "AT_RISK_BOOKINGS";

/** "TODAY", "TOMORROW" or an ISO date (YYYY-MM-DD). */
export type VoiceBookingDay = "TODAY" | "TOMORROW" | (string & {});

export type VoiceBookingV1_2 = {
  serviceType: string;
  day: VoiceBookingDay | null;
  /** "HH:MM" as heard, not yet converted to 24-hour time unless the speaker said it that way. */
  time: string | null;
  /** The words used for the time, e.g. "two", "5 pm". */
  spokenTime: string;
  /** Only when am or pm was actually spoken. */
  meridiem?: "AM" | "PM" | null;
};

export type VoiceCancelV1_2 = {
  reference?: string | null;
  time?: string | null;
  /** Only when am or pm was actually spoken. */
  meridiem?: "AM" | "PM" | null;
  serviceType?: string | null;
  day?: VoiceBookingDay | null;
};

export type VoiceRecipeV1_2 = {
  serviceType: string;
  lines: VoiceLineV1[];
};

export type VoiceInterpretationV1_2 = Omit<VoiceInterpretationV1_1, "schemaVersion" | "intent" | "question"> & {
  schemaVersion: "1.2";
  intent: VoiceIntentV1_2;
  question?: {
    kind: VoiceQuestionKindV1_2;
    productId?: string | null;
    period?: VoiceQuestionPeriod | null;
    serviceType?: string | null;
    count?: number | null;
  };
  bookings?: VoiceBookingV1_2[];
  cancel?: VoiceCancelV1_2;
  recipe?: VoiceRecipeV1_2;
};

/** Any interpretation the host accepts: v1.0, v1.1 or v1.2. */
export type VoiceInterpretation = VoiceInterpretationV1 | VoiceInterpretationV1_1 | VoiceInterpretationV1_2;

/* ------------------------------------------------------------------------ */
/* Catalogue context the host gives the voice package (PRD section 11).      */
/* A read-only recognition subset. Never a source of business truth.         */
/* ------------------------------------------------------------------------ */

export type VoiceContextV1 = {
  schemaVersion: "1.0";
  locale: string;
  allowedIntents: Array<Exclude<VoiceIntent, "UNKNOWN">>;
  products: Array<{
    id: string;
    name: string;
    aliases: string[];
    units: string[];
  }>;
  employees: Array<{ id: string; name: string }>;
  recentServiceReferences: string[];
  /** Optional (added with v1.2): the salon's service types, exactly as stored, for BOOK and CANCEL_BOOKING. */
  serviceTypes?: string[];
};

/* ------------------------------------------------------------------------ */
/* Expected public interface of Satish's package (PRD section 9.1).          */
/* The host adapter (`lib/integrations/voice.ts`) codes against these.       */
/* ------------------------------------------------------------------------ */

export type VoiceRecorderState =
  | "IDLE"
  | "REQUESTING_PERMISSION"
  | "LISTENING"
  | "UPLOADING"
  | "PROCESSING"
  | "READY"
  | "ERROR"
  | "CANCELLED";

export type VoiceRecorderEvent = {
  state: VoiceRecorderState;
  /** Present when state is READY: the captured audio. */
  audio?: Blob;
  mimeType?: string;
  /** Present when state is ERROR: a stable error code, e.g. PERMISSION_DENIED. */
  errorCode?: string;
  message?: string;
};

export type VoiceRecorderController = {
  start(): Promise<void>;
  stop(): Promise<void>;
  cancel(): void;
  subscribe(listener: (event: VoiceRecorderEvent) => void): () => void;
  dispose(): void;
};

export type VoiceRecorderOptions = {
  maxDurationMs?: number;
  maxBytes?: number;
  preferredMimeTypes?: string[];
};

export type VoiceAvailability = {
  available: boolean;
  /** Stable reason code when unavailable, e.g. PROVIDER_NOT_CONFIGURED. */
  reason?: string;
  provider?: string;
  locales?: string[];
};

export type InterpretAudioArgs = {
  audio: Blob | ArrayBuffer | Uint8Array;
  mimeType: string;
  locale: string;
  context: VoiceContextV1;
  requestId: string;
};

export type InterpretTextArgs = {
  transcript: string;
  locale: string;
  context: VoiceContextV1;
  requestId: string;
};

/** Server-side engine surface the host calls from `/api/voice/interpret`. */
export type VoiceEngine = {
  interpretAudio(args: InterpretAudioArgs): Promise<VoiceInterpretation>;
  interpretText(args: InterpretTextArgs): Promise<VoiceInterpretation>;
  getVoiceAvailability(): VoiceAvailability | Promise<VoiceAvailability>;
  speakText?(text: string, options?: Record<string, unknown>): Promise<void>;
};
