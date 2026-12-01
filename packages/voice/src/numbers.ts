/**
 * Finds every number a speaker actually said, as digits ("40", "1.5", "1,000")
 * or words ("forty", "two hundred", "one and a half", "a tube"). Used to make
 * sure the language model never returns a quantity that was not spoken.
 */
const UNITS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000 };

function isNumberWord(w: string): boolean {
  return w in UNITS || w in TENS || w in SCALES;
}

/** Parses a run of number words, e.g. ["two", "hundred", "fifty"] -> 250. */
function wordsToNumber(words: string[]): number {
  let total = 0;
  let current = 0;
  for (const w of words) {
    if (w in UNITS) current += UNITS[w];
    else if (w in TENS) current += TENS[w];
    else if (w === "hundred") current = (current || 1) * 100;
    else if (w === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
    }
  }
  return total + current;
}

export function spokenNumbers(transcript: string): Set<number> {
  const found = new Set<number>();
  const text = transcript.toLowerCase();

  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const n = Number(m[0].replace(/,/g, ""));
    if (Number.isFinite(n)) found.add(n);
  }

  const words = text.replace(/-/g, " ").split(/[^a-z]+/).filter(Boolean);
  let run: string[] = [];
  const flush = () => {
    if (run.length) {
      found.add(wordsToNumber(run));
      // "one fifty" is often said for 150; "two forty" for 240.
      if (run.length === 2 && run[0] in UNITS && run[1] in TENS) found.add(UNITS[run[0]] * 100 + TENS[run[1]]);
    }
    run = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    // "and" joins only after a scale ("two hundred and fifty"); "three and sixty" is two numbers.
    const joinsScale = w === "and" && run.length > 0 && run[run.length - 1] in SCALES && i + 1 < words.length && isNumberWord(words[i + 1]);
    if (isNumberWord(w) || joinsScale) {
      // "eleven, two and five" is three numbers: two units (or two tens) in a row never make one.
      const last = run[run.length - 1];
      if (last && ((w in UNITS && last in UNITS) || (w in TENS && last in TENS))) flush();
      if (w !== "and") run.push(w);
    } else {
      flush();
    }
  }
  flush();

  // "a tube", "an extra bottle", "one and a half", "half a kilo".
  if (/\b(a|an|single)\b/.test(text)) found.add(1);
  if (/\bhalf\b/.test(text)) {
    found.add(0.5);
    for (const n of [...found]) if (Number.isInteger(n) && n > 0) found.add(n + 0.5);
  }
  if (/\b(a )?dozen\b/.test(text)) found.add(12);
  if (/\b(a )?couple\b/.test(text)) found.add(2);
  return found;
}

/** True when `value` was spoken, allowing for float noise. */
export function wasSpoken(value: number, transcript: string): boolean {
  for (const n of spokenNumbers(transcript)) if (Math.abs(n - value) < 1e-9) return true;
  return false;
}
