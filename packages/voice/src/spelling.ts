/**
 * Snaps near-miss product words in a transcript to the catalogue's spelling before
 * the language model reads it. Speech-to-text writes "moka" or "moca" for "Mocha";
 * the model then spends many seconds deciding what was meant, enough to run out the
 * request budget. Only the model's copy is changed: the transcript shown to the user,
 * and the check that every number was spoken, use the original words.
 */
import type { VoiceContextV1 } from "../../contracts/voice";

function distance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length];
}

/** Catalogue words worth matching: alphabetic, 4+ letters (short words like "gel" collide with everyday words). */
function catalogueWords(context: VoiceContextV1): Set<string> {
  const words = new Set<string>();
  for (const p of context.products) {
    for (const name of [p.name, ...p.aliases]) {
      for (const w of name.toLowerCase().split(/[^a-z]+/)) if (w.length >= 4) words.add(w);
    }
  }
  return words;
}

/** Everyday words that are one letter from a product word but must never be changed. */
const KEEP = new Set(["fail", "developed", "tone", "mass", "task", "mark", "less", "more", "sell", "took", "told", "toned", "fall", "full", "shop", "show", "with", "will", "what", "when", "were", "used", "uses"]);

/**
 * Mishearings seen from speech-to-text (or close to them) that are two or more letters
 * away, so the one-letter rule below cannot catch them. A wider rule would be unsafe:
 * "short" is two letters from "sheet". Applied only when the target word is in the catalogue.
 */
const HEARD_AS: Record<string, string> = {
  moka: "mocha", mokka: "mocha", mocca: "mocha", mokha: "mocha", mocka: "mocha",
  tonar: "toner", tonnar: "toner",
  bleech: "bleach", blitch: "bleach",
  devloper: "developer", devlopper: "developer",
  keratine: "keratin", kerating: "keratin",
  argon: "argan",
  shampu: "shampoo",
};

export function snapProductWords(transcript: string, context: VoiceContextV1): string {
  const known = catalogueWords(context);
  return transcript.replace(/[A-Za-z]+/g, (word) => {
    const lower = word.toLowerCase();
    const heard = HEARD_AS[lower];
    if (heard && known.has(heard)) return heard;
    if (lower.length < 4 || known.has(lower) || KEEP.has(lower)) return word;
    let best: string | null = null;
    for (const target of known) {
      if (target[0] !== lower[0] || Math.abs(target.length - lower.length) > 1) continue;
      if (distance(lower, target) === 1) {
        if (best && best !== target) return word; // two candidates: leave it to the model
        best = target;
      }
    }
    return best ?? word;
  });
}
