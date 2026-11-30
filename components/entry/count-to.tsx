"use client";

import { useEffect, useState } from "react";
import { formatQty } from "@/lib/format";

/**
 * Shows the saved amount, counting from the old value to the new one once (about 0.8 s).
 * It only animates a change the server has already committed. Reduced motion shows the final value.
 */
export function CountTo({ from, to, unit, testId }: { from: string; to: string; unit: string; testId?: string }) {
  const start = Number(from);
  const end = Number(to);
  const [value, setValue] = useState(start);

  useEffect(() => {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const began = performance.now();
    const duration = reduce ? 0 : 800;
    const step = (t: number) => {
      const p = duration === 0 ? 1 : Math.min(1, (t - began) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(p >= 1 ? end : start + (end - start) * eased);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [start, end]);

  const shown = value === end ? to : String(Number.isInteger(start) && Number.isInteger(end) ? Math.round(value) : Math.round(value * 10) / 10);
  return (
    <span data-testid={testId} aria-label={formatQty(to, unit)}>
      {formatQty(shown, unit)}
    </span>
  );
}
