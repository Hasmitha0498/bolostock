export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse space-y-4">
      <span className="sr-only">Loading your salon...</span>
      <div className="h-9 w-2/3 rounded-xl bg-line" />
      <div className="h-5 w-1/2 rounded-xl bg-line" />
      <div className="mt-6 h-40 rounded-[1.25rem] bg-line" />
      <div className="grid grid-cols-3 gap-3">
        <div className="h-24 rounded-[1.25rem] bg-line" />
        <div className="h-24 rounded-[1.25rem] bg-line" />
        <div className="h-24 rounded-[1.25rem] bg-line" />
      </div>
    </div>
  );
}
