"use client";

import { useState } from "react";
import { ExternalLink, Play } from "lucide-react";
import { CONCEPT_FILM } from "./videos";

/**
 * The submitted concept film on YouTube. A thumbnail stands in until the visitor presses play,
 * so YouTube loads nothing until then. Uses youtube-nocookie.com.
 */
export function ConceptFilm() {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="overflow-hidden rounded-[1.25rem] border border-line bg-surface">
      <div className="relative aspect-video bg-charcoal">
        {playing ? (
          <iframe
            className="size-full"
            src={`https://www.youtube-nocookie.com/embed/${CONCEPT_FILM.id}?autoplay=1&rel=0&cc_load_policy=1`}
            title="Why we built BoloStock (concept film)"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            data-testid="concept-film-player"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="group absolute inset-0 size-full cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-forest/40"
            aria-label="Watch the story: Why we built BoloStock, concept film on YouTube"
            data-testid="concept-film-play"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail, loaded lazily */}
            <img
              src={`https://i.ytimg.com/vi/${CONCEPT_FILM.id}/maxresdefault.jpg`}
              alt=""
              className="size-full object-cover opacity-90"
              loading="lazy"
              decoding="async"
              width={1280}
              height={720}
            />
            <span className="absolute inset-0 flex items-center justify-center bg-charcoal/20 transition-colors group-hover:bg-charcoal/30">
              <span className="flex items-center gap-2.5 rounded-full bg-white px-5 py-3 font-bold text-forest shadow-lg">
                <Play className="size-5 fill-current" aria-hidden /> Watch the story
              </span>
            </span>
          </button>
        )}
      </div>
      <p className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-muted-strong">
        <span>Concept film · YouTube</span>
        <a href={CONCEPT_FILM.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-forest underline">
          Open on YouTube <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </p>
    </div>
  );
}
