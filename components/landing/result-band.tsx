"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";

const RESULTS = [
  { value: 2, prefix: "", suffix: "", label: "products recorded", note: "from one sentence" },
  { value: 790, prefix: "", suffix: " g", label: "Mocha 5.3 left", note: "down from 830 g" },
  { value: 414, prefix: "₹", suffix: "", label: "product cost", note: "added to service 218" },
  { value: 1, prefix: "", suffix: "", label: "order alert", note: "before it runs out" },
];

/** "One sentence, four results": counts up once when scrolled into view. Values come from the example in the hero. */
export function ResultBand() {
  const ref = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) {
      const t = setTimeout(() => setProgress(1), 0);
      return () => clearTimeout(t);
    }
    let frame = 0;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      const start = performance.now();
      const tick = (t: number) => {
        const p = Math.min(1, (t - start) / 1100);
        setProgress(1 - Math.pow(1 - p, 3));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section aria-labelledby="results-band-title" className="border-y border-line bg-surface">
      <div ref={ref} className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <h2 id="results-band-title" className="text-center text-sm font-bold uppercase tracking-[0.08em] text-muted-strong">
          One sentence. Four results. No typing.
        </h2>
        <ol className="mt-8 grid grid-cols-2 gap-y-8 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] lg:items-center">
          {RESULTS.map((r, i) => (
            <li key={r.label} className="contents">
              <div className="text-center">
                <p className="text-[2.6rem] font-extrabold leading-none tracking-tight text-forest sm:text-5xl">
                  {r.prefix}
                  {Math.round(r.value * progress).toLocaleString("en-IN")}
                  {r.suffix}
                </p>
                <p className="mt-2 font-bold">{r.label}</p>
                <p className="text-sm text-muted-strong">{r.note}</p>
              </div>
              {i < RESULTS.length - 1 && <ArrowRight aria-hidden className="mx-auto hidden size-6 text-sage-strong lg:block" />}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
