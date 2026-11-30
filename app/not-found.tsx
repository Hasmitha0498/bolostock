import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl card p-6">
      <h1 className="text-xl font-extrabold">We couldn&apos;t find that.</h1>
      <p className="mt-2 text-muted-strong">It may belong to another demo session, or the sample salon was reset.</p>
      <Link href="/" className="btn btn-primary mt-4">
        Go home
      </Link>
    </div>
  );
}
