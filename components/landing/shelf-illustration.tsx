/**
 * A salon shelf shared by the whole team. Fill levels hint at stock going down,
 * and the tags show what usually goes unrecorded. Decorative.
 */
export function ShelfIllustration() {
  return (
    <svg viewBox="0 0 520 300" className="h-auto w-full" role="img" aria-label="A shared salon shelf with colour tubes, developer, bleach, toner and a mask tub, some running low, with nobody sure who used what">
      {/* wall and shelf */}
      <rect x="0" y="0" width="520" height="300" rx="28" fill="#F7F7F2" />
      <rect x="30" y="214" width="460" height="14" rx="7" fill="#D9C7A7" />
      <rect x="44" y="228" width="12" height="40" rx="4" fill="#CBB792" />
      <rect x="464" y="228" width="12" height="40" rx="4" fill="#CBB792" />

      {/* Mocha 5.3 tube */}
      <g>
        <rect x="62" y="104" width="54" height="110" rx="12" fill="#ffffff" stroke="#1D302A" strokeOpacity="0.15" strokeWidth="2" />
        <rect x="62" y="150" width="54" height="64" rx="12" fill="#7B4A2E" />
        <rect x="74" y="88" width="30" height="20" rx="5" fill="#1D302A" />
        <text x="89" y="138" textAnchor="middle" fontSize="12" fontWeight="700" fill="#1D302A">5.3</text>
      </g>
      {/* Developer bottle */}
      <g>
        <rect x="140" y="80" width="62" height="134" rx="16" fill="#ffffff" stroke="#1D302A" strokeOpacity="0.15" strokeWidth="2" />
        <rect x="140" y="120" width="62" height="94" rx="16" fill="#E3EEE8" />
        <rect x="158" y="62" width="26" height="22" rx="5" fill="#194D43" />
        <text x="171" y="170" textAnchor="middle" fontSize="11" fontWeight="700" fill="#194D43">DEV 20</text>
      </g>
      {/* Bleach tin, running low */}
      <g>
        <rect x="226" y="140" width="76" height="74" rx="12" fill="#ffffff" stroke="#1D302A" strokeOpacity="0.15" strokeWidth="2" />
        <rect x="226" y="196" width="76" height="18" rx="9" fill="#F7E7CB" />
        <rect x="222" y="130" width="84" height="14" rx="6" fill="#65736D" />
        <text x="264" y="180" textAnchor="middle" fontSize="11" fontWeight="700" fill="#7A4B06">BLEACH</text>
      </g>
      {/* Toner bottle */}
      <g>
        <rect x="326" y="110" width="48" height="104" rx="14" fill="#ffffff" stroke="#1D302A" strokeOpacity="0.15" strokeWidth="2" />
        <rect x="326" y="150" width="48" height="64" rx="14" fill="#C9B6E4" />
        <rect x="340" y="94" width="20" height="20" rx="5" fill="#1D302A" />
      </g>
      {/* Mask tub */}
      <g>
        <rect x="396" y="150" width="74" height="64" rx="14" fill="#ffffff" stroke="#1D302A" strokeOpacity="0.15" strokeWidth="2" />
        <rect x="396" y="170" width="74" height="44" rx="14" fill="#F8E4DF" />
        <rect x="392" y="140" width="82" height="14" rx="6" fill="#1D302A" />
      </g>

      {/* tags */}
      <g>
        <rect x="18" y="28" width="168" height="40" rx="20" fill="#ffffff" stroke="#E2E4DC" strokeWidth="2" />
        <text x="102" y="53" textAnchor="middle" fontSize="14" fontWeight="700" fill="#1D302A">Who used this?</text>
        <path d="M90 68 L84 86" stroke="#B9A27A" strokeWidth="2" strokeDasharray="4 4" />
      </g>
      <g>
        <rect x="206" y="42" width="140" height="40" rx="20" fill="#F7E7CB" />
        <text x="276" y="67" textAnchor="middle" fontSize="14" fontWeight="700" fill="#7A4B06">Running low</text>
        <path d="M264 82 L264 126" stroke="#B9A27A" strokeWidth="2" strokeDasharray="4 4" />
      </g>
      <g>
        <rect x="350" y="28" width="156" height="40" rx="20" fill="#F8E4DF" />
        <text x="428" y="53" textAnchor="middle" fontSize="14" fontWeight="700" fill="#9A3524">Spilled? Not noted</text>
        <path d="M352 68 L350 92" stroke="#B9A27A" strokeWidth="2" strokeDasharray="4 4" />
      </g>
    </svg>
  );
}
