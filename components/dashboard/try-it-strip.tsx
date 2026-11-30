"use client";

import { useState } from "react";
import Link from "next/link";
import { Play, X } from "lucide-react";
import { ProductDemoVideo } from "@/components/landing/product-demo-video";
import { PRODUCT_DEMO } from "@/components/landing/videos";

/**
 * The small "New here?" strip at the top of Home. Visitors can watch the short product demo in place
 * (it loads only when they ask) or go straight to making an entry. No autoplay, no pop-up.
 */
export function TryItStrip() {
  const [open, setOpen] = useState(false);
  const duration = `0:${String(PRODUCT_DEMO.seconds).padStart(2, "0")}`;
  return (
    <div className="mt-4 rounded-2xl border border-sage-strong bg-sage px-4 py-3 text-[0.95rem] text-charcoal" data-testid="try-it">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-bold text-forest">New here?</span> Watch how one stock update changes tomorrow&apos;s plan, or{" "}
          <Link href="/entry" className="font-semibold text-forest underline underline-offset-2">
            make an entry
          </Link>{" "}
          like &ldquo;Priya used 40 grams of bleach powder for service 218&rdquo;.
        </p>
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
            {!open && <span className="font-medium text-white/75">{duration}</span>}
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
