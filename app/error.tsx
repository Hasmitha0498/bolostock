"use client";

import Link from "next/link";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const dbMissing = /DATABASE_URL/.test(error.message);
  return (
    <div role="alert" className="mx-auto max-w-xl rounded-[1.25rem] border border-coral-line bg-coral p-6">
      <h1 className="text-xl font-extrabold text-coral-ink">We couldn&apos;t load this page.</h1>
      <p className="mt-2 text-charcoal">
        {dbMissing ? "The database is not set up yet, so your stock can't be shown. See the README to connect PostgreSQL." : "Nothing was changed. Please try again."}
      </p>
      <div className="mt-4 flex gap-3">
        <button type="button" className="btn btn-primary" onClick={reset}>
          Try again
        </button>
        <Link href="/demo" className="btn btn-secondary">
          Go home
        </Link>
      </div>
    </div>
  );
}
