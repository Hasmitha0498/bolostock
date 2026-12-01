"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { PRODUCT_DEMO } from "./videos";

/**
 * The one-minute product demo, recorded on the live site. Only the poster loads with the page;
 * the video loads and plays when the visitor presses the button (no autoplay with sound).
 */
export function ProductDemoVideo({ startPlaying = false }: { startPlaying?: boolean }) {
  // startPlaying: the visitor already chose to watch (for example from Home), so skip the poster step.
  const [playing, setPlaying] = useState(startPlaying);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (playing) video.current?.focus();
  }, [playing]);

  return (
    <div className="overflow-hidden rounded-[1.5rem] border border-line bg-surface shadow-[0_20px_60px_-30px_rgb(29_48_42/0.35)]">
      <div className="relative aspect-video">
        {playing ? (
          <video
            ref={video}
            className="size-full bg-oat"
            src={PRODUCT_DEMO.src}
            poster={PRODUCT_DEMO.poster}
            controls
            autoPlay
            playsInline
            preload="auto"
            aria-label="BoloStock product demo"
            data-testid="product-demo-player"
          >
            {/* The video has its captions burned in, so this track is off by default (CC turns it on; screen readers still get it). */}
            <track kind="captions" src={PRODUCT_DEMO.captions} srcLang="en" label="English" />
          </video>
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="group absolute inset-0 size-full cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-forest/40"
            aria-label={`Watch product demo, ${PRODUCT_DEMO.spoken}`}
            data-testid="product-demo-play"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- static poster, sized by aspect-video */}
            <img
              src={PRODUCT_DEMO.poster}
              alt="Two appointments tomorrow, 100 g of bleach needed, 80 g recorded, 20 g short"
              className="size-full object-cover"
              loading="lazy"
              decoding="async"
              width={1280}
              height={720}
            />
            <span className="absolute inset-0 flex items-center justify-center bg-charcoal/0 transition-colors group-hover:bg-charcoal/10">
              <span className="flex items-center gap-2 rounded-full bg-forest px-3.5 py-2 text-sm font-bold text-white shadow-lg transition-transform group-hover:scale-105 sm:gap-3 sm:px-6 sm:py-3.5 sm:text-lg">
                <Play className="size-4 fill-current sm:size-5" aria-hidden /> Watch product demo
                <span className="font-semibold text-white/80">{PRODUCT_DEMO.clock}</span>
              </span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
