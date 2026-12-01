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

const COUNT_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16", seventeen: "17",
  eighteen: "18", nineteen: "19", twenty: "20",
};
const COUNT_BEFORE_BOOKINGS = new RegExp(
  `(^|[^a-z0-9-])(${Object.keys(COUNT_WORDS).join("|")})(?=((?:\\s+[a-z]+){0,3})\\s+(?:appointments?|bookings?)\\b)`,
  "gi",
);

/**
 * Writes a spelled-out appointment count as digits for the model: "add three air color
 * appointments" becomes "add 3 air color appointments". Measured on the live site, the
 * spelled-out count timed out 6 times in 8 and the digit 2 in 8. Only a lone count word
 * up to three words before "appointment(s)" or "booking(s)" changes, so quantities such
 * as "two fifty grams" or "one and a half tubes" are left as said. As above, only the
 * model's copy changes; the guards still check the original words.
 */
export function countsAsDigits(sentence: string): string {
  return sentence.replace(COUNT_BEFORE_BOOKINGS, (match, before: string, word: string, between: string, offset: number) => {
    const previous = (sentence.slice(0, offset + before.length).match(/([a-z]+)[\s-]*$/i)?.[1] ?? "").toLowerCase();
    if (previous in COUNT_WORDS || /^(and|hundred|thousand|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)$/.test(previous)) return match;
    if (/\b(and|hundred|thousand)\b/i.test(between) || between.split(/\s+/).some((w) => w.toLowerCase() in COUNT_WORDS)) return match;
    return before + COUNT_WORDS[word.toLowerCase()];
  });
}
