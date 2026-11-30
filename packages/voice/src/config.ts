/**
 * Server-side configuration, read from the environment on every call so a key
 * added in Vercel takes effect without a code change. Keys are never logged.
 */
export const DEFAULT_LLM_MODEL = "google/gemini-3.7-flash";
export const STT_PROVIDER = "gnani-prisma-v3.0";

export type VoiceConfig = {
  gnaniKey: string | null;
  openRouterKey: string | null;
  llmModel: string;
  /** Send catalogue aliases to Gnani as keywords. Off by default: boosting caused mishearings before. */
  sttKeywords: boolean;
};

function read(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

export function readConfig(): VoiceConfig {
  return {
    gnaniKey: read("GNANI_API_KEY"),
    openRouterKey: read("OPENROUTER_API_KEY"),
    llmModel: read("VOICE_LLM_MODEL") ?? DEFAULT_LLM_MODEL,
    sttKeywords: read("VOICE_STT_KEYWORDS") === "1",
  };
}
