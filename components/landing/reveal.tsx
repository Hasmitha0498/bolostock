"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Fades a section in once as it scrolls into view. Server HTML is fully visible (no-JS, reader modes, full-page
 * captures); only sections that start below the fold are hidden after hydration, then revealed on scroll.
 */
export function Reveal({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"static" | "hidden" | "shown">("static");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("shown");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -5% 0px", threshold: 0 },
    );
    const t = setTimeout(() => {
      setState("hidden");
      io.observe(el);
    }, 0);
    return () => {
      clearTimeout(t);
      io.disconnect();
    };
  }, []);

  const motion = state === "static" ? "" : `transition-all duration-700 ease-out ${state === "shown" ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"}`;
  return (
    <div ref={ref} style={state === "static" ? undefined : { transitionDelay: `${delay}ms` }} className={`${motion} ${className}`}>
      {children}
    </div>
  );
}
