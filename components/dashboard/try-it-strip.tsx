"use client";

import { useState } from "react";
import Link from "next/link";
import { Play, X } from "lucide-react";
import { ProductDemoVideo } from "@/components/landing/product-demo-video";
import { PRODUCT_DEMO } from "@/components/landing/videos";
import { TalkButton } from "@/components/voice/assistant";

/**
 * The small "New here?" strip at the top of Home. Visitors can watch the short product demo in place
 * (it loads only when they ask) or go straight to making an entry. No autoplay, no pop-up.
 */
export function TryItStrip() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 rounded-2xl border border-sage-strong bg-sage px-4 py-3 text-[0.95rem] text-charcoal" data-testid="try-it">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p>
            <span className="font-bold text-forest">New here?</span> Talk to BoloStock, or watch the one-minute demo.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <TalkButton
              prefill="Add three hair colour appointments tomorrow at 11, 2 and 5."
              className="inline-flex min-h-10 items-center rounded-full border border-forest/30 bg-white px-3.5 text-sm font-semibold text-forest hover:border-forest"
              testId="chip-book"
            >
              Book tomorrow
            </TalkButton>
            <TalkButton
              prefill="Are we ready for tomorrow?"
              className="inline-flex min-h-10 items-center rounded-full border border-forest/30 bg-white px-3.5 text-sm font-semibold text-forest hover:border-forest"
              testId="chip-ready"
            >
              Can we handle tomorrow?
            </TalkButton>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-4">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="demo-video-panel"
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-forest px-4 font-semibold text-white hover:bg-forest/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-forest/30"
            data-testid="watch-demo"
          >
            {open ? <X className="size-4" aria-hidden /> : <Play className="size-4 fill-current" aria-hidden />}
            {open ? "Close video" : "Watch product demo"}
            {!open && <span className="font-medium text-white/75">{PRODUCT_DEMO.clock}</span>}
          </button>
          <Link href="/" className="font-semibold text-forest underline underline-offset-2">
            What is BoloStock?
          </Link>
        </div>
      </div>
      {open && (
        <div id="demo-video-panel" className="mt-3">
          <ProductDemoVideo startPlaying />
        </div>
      )}
    </div>
  );
}
