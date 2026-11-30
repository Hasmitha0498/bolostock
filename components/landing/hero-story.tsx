"use client";

import { useEffect, useState } from "react";
import { CircleCheck, Mic, ShoppingBag } from "lucide-react";

const STEPS = 4;
const STEP_MS = 1700;
const HOLD_MS = 3200;

/**
 * Hero illustration: one spoken sentence becoming a checked entry, a stock change and an alert.
 * Plays step by step, holds, then replays. With reduced motion everything is shown at once.
 */
export function HeroStory() {
  const [shown, setShown] = useState(1);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setShown(STEPS), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setShown((s) => (s >= STEPS ? 1 : s + 1)), shown >= STEPS ? HOLD_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [shown]);

  const step = (n: number) =>
    `transition-all duration-500 ease-out ${shown >= n ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"}`;

  return (
    <div className="relative mx-auto w-full max-w-md" aria-label="Example: a spoken entry becomes a saved record and an alert" role="img">
      <div className="rounded-[2rem] border border-line bg-surface p-4 shadow-[0_30px_60px_-30px_rgba(25,77,67,0.35)] sm:p-5">
        <div className="flex items-center justify-between px-1 pb-3">
          <span className="text-sm font-bold">Saluna Studio</span>
          <span className="chip bg-sage text-forest">Example</span>
        </div>

        {/* 1. Spoken */}
        <div className="flex items-start gap-3 rounded-2xl bg-forest p-4 text-white">
          <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-forest">
            {shown === 1 && <span aria-hidden className="listening-ring absolute inset-0 rounded-full bg-white/50" />}
            <Mic className="relative size-5" aria-hidden />
          </span>
          <p className="text-[0.98rem] font-semibold leading-snug">
            &ldquo;Priya used 40 grams of Mocha 5.3 and 60 ml of developer for service 218.&rdquo;
          </p>
        </div>

        {/* 2. Checked */}
        <div className={`mt-3 rounded-2xl border border-line p-4 ${step(2)}`}>
          <p className="text-sm font-bold text-forest">Is this correct?</p>
          <div className="mt-2 space-y-1.5 text-[0.95rem]">
            <div className="flex justify-between">
              <span>Mocha 5.3</span>
              <strong>40 g</strong>
            </div>
            <div className="flex justify-between">
              <span>Developer 20 vol</span>
              <strong>60 ml</strong>
            </div>
            <div className="flex justify-between border-t border-line pt-1.5">
              <span>Product cost</span>
              <strong className="text-forest">₹414</strong>
            </div>
          </div>
        </div>

        {/* 3. Saved */}
        <div className={`mt-3 flex items-center justify-between rounded-2xl bg-sage p-4 ${step(3)}`}>
          <span className="flex items-center gap-2 text-sm font-bold text-forest">
            <CircleCheck className="size-5" aria-hidden /> Saved
          </span>
          <span className="text-[0.95rem]">
            Mocha 5.3 <span className="text-muted-strong">830 g</span> → <strong className="text-lg text-forest">790 g</strong>
          </span>
        </div>

        {/* 4. Action */}
        <div className={`mt-3 rounded-2xl border border-amber-line bg-amber p-4 ${step(4)}`}>
          <p className="label-caps flex items-center gap-2 text-amber-ink">
            <ShoppingBag className="size-4" aria-hidden /> Time to order
          </p>
          <p className="mt-1 text-[0.95rem]">Mocha 5.3 is below its order level. Suggested: 10 tubes.</p>
        </div>
      </div>
    </div>
  );
}
