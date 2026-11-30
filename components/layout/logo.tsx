export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span
        aria-hidden
        className="flex size-10 items-center justify-center rounded-xl bg-forest text-xl font-extrabold leading-none text-white"
      >
        b
      </span>
      <span className={`font-extrabold tracking-tight text-forest ${compact ? "text-lg" : "text-xl"}`}>BoloStock</span>
    </span>
  );
}
