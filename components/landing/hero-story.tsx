"use client";

import { useEffect, useState } from "react";
import { BadgeIndianRupee, CircleCheck, Mic, ShieldCheck, ShoppingBag } from "lucide-react";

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
      <div aria-hidden className="absolute -right-10 -top-10 size-48 rounded-full bg-sage blur-2xl" />
      <div aria-hidden className="absolute -bottom-12 -left-12 size-56 rounded-full bg-amber/70 blur-3xl" />
      <div aria-hidden className="float-slow absolute -left-8 -top-5 z-10 hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 text-sm font-bold shadow-lg lg:flex">
        <Mic className="size-4 text-forest" /> No typing, no forms
      </div>
      <div aria-hidden className="float-slower absolute -bottom-5 -right-6 z-10 hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 text-sm font-bold shadow-lg lg:flex">
        <BadgeIndianRupee className="size-4 text-forest" /> Cost worked out
      </div>
      <div aria-hidden className="float-slow absolute -bottom-5 -left-8 z-10 hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-2 text-sm font-bold shadow-lg lg:flex">
        <ShieldCheck className="size-4 text-forest" /> Checked before saving
      </div>
      <div className="relative rounded-[2rem] border border-line bg-surface p-4 shadow-[0_30px_60px_-30px_rgba(25,77,67,0.35)] sm:p-5">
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
          <div className="min-w-0">
            <p className="text-[0.98rem] font-semibold leading-snug">
              &ldquo;Priya used 40 grams of bleach powder for service 218.&rdquo;
            </p>
            <div aria-hidden className={`mt-2 flex h-4 items-center gap-[3px] transition-opacity duration-500 ${shown === 1 ? "opacity-100" : "opacity-40"}`}>
              {[0.5, 0.9, 0.6, 1, 0.7, 0.4, 0.85, 0.55, 0.95, 0.5, 0.75, 0.45, 0.8, 0.6].map((h, i) => (
                <span
                  key={i}
                  className={`w-[3px] rounded-full bg-white/80 ${shown === 1 ? "wave-bar" : ""}`}
                  style={{ height: `${h * 100}%`, animationDelay: `${i * 70}ms` }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* 2. Checked */}
        <div className={`mt-3 rounded-2xl border border-line p-4 ${step(2)}`}>
          <p className="text-sm font-bold text-forest">Is this correct?</p>
          <div className="mt-2 space-y-1.5 text-[0.95rem]">
            <div className="flex justify-between">
              <span>Bleach powder</span>
              <strong>40 g</strong>
            </div>
            <div className="flex justify-between">
              <span>Service</span>
              <strong>218, Priya</strong>
            </div>
            <div className="flex justify-between border-t border-line pt-1.5">
              <span>Product cost</span>
              <strong className="text-forest">₹112</strong>
            </div>
          </div>
        </div>

        {/* 3. Saved */}
        <div className={`mt-3 flex items-center justify-between rounded-2xl bg-sage p-4 ${step(3)}`}>
          <span className="flex items-center gap-2 text-sm font-bold text-forest">
            <CircleCheck className="size-5" aria-hidden /> Saved
          </span>
          <span className="text-[0.95rem]">
            Bleach <span className="text-muted-strong">120 g</span> → <strong className="text-lg text-forest">80 g</strong>
          </span>
        </div>

        {/* 4. Action */}
        <div className={`mt-3 rounded-2xl border border-amber-line bg-amber p-4 ${step(4)}`}>
          <p className="label-caps flex items-center gap-2 text-amber-ink">
            <ShoppingBag className="size-4" aria-hidden /> Tomorrow&apos;s services may be affected
          </p>
          <p className="mt-1 text-[0.95rem]">2 lightening appointments need about 100 g. You have 80 g. About 20 g short.</p>
        </div>
      </div>
    </div>
  );
}
