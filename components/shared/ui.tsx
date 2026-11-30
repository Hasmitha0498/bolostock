import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight, CircleAlert, Info, TriangleAlert } from "lucide-react";

export function PageHeader({ title, description, eyebrow, action }: { title: string; description?: ReactNode; eyebrow?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-charcoal sm:text-[2.1rem]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-base text-muted-strong sm:text-lg">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id={id} className="text-lg font-bold text-charcoal">
        {children}
      </h2>
      {action}
    </div>
  );
}

export type Tone = "amber" | "coral" | "sage" | "plain";

export const toneSurface: Record<Tone, string> = {
  amber: "bg-amber border-amber-line",
  coral: "bg-coral border-coral-line",
  sage: "bg-sage border-sage-strong",
  plain: "bg-surface border-line",
};

export const toneInk: Record<Tone, string> = {
  amber: "text-amber-ink",
  coral: "text-coral-ink",
  sage: "text-forest",
  plain: "text-muted-strong",
};

export function StatusPill({ status, label }: { status: "ORDER_SOON" | "ENOUGH" | "CHECK"; label: string }) {
  const cls =
    status === "ORDER_SOON" ? "bg-amber text-amber-ink" : status === "CHECK" ? "bg-coral text-coral-ink" : "bg-sage text-forest";
  return <span className={`chip ${cls}`}>{label}</span>;
}

export function Notice({ tone = "plain", title, children, role }: { tone?: Tone; title?: string; children?: ReactNode; role?: "alert" | "status" }) {
  const Icon = tone === "coral" ? CircleAlert : tone === "amber" ? TriangleAlert : Info;
  return (
    <div role={role} className={`flex gap-3 rounded-2xl border p-4 ${toneSurface[tone]}`}>
      <Icon className={`mt-0.5 size-5 shrink-0 ${toneInk[tone]}`} aria-hidden />
      <div className={`min-w-0 text-[0.95rem] ${tone === "plain" ? "text-charcoal" : toneInk[tone]}`}>
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? "mt-1" : ""}>{children}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-start gap-2 p-6">
      <p className="text-lg font-bold">{title}</p>
      {children && <div className="text-muted-strong">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function RowLink({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={`group flex items-center gap-3 rounded-2xl p-3 hover:bg-oat ${className}`}>
      <div className="min-w-0 flex-1">{children}</div>
      <ChevronRight className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

export function Figure({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-strong">{label}</dt>
      <dd className="mt-0.5 break-words font-bold text-charcoal">{value}</dd>
    </div>
  );
}
