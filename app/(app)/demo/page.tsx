import Link from "next/link";
import { ArrowRight, MessageCircleQuestion, Mic } from "lucide-react";
import { getDashboard } from "@/lib/analytics/views";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { formatDateKey, formatRupees } from "@/lib/format";
import { InsightCardView } from "@/components/insights/insight-card";
import { ActivityRow } from "@/components/inventory/activity-row";
import { StockHealth } from "@/components/charts/stock-health";
import { SpendChart } from "@/components/charts/spend-chart";
import { EmptyState, SectionTitle } from "@/components/shared/ui";
import { MoneyWatch } from "@/components/dashboard/money-watch";

export const dynamic = "force-dynamic";
export const metadata = { title: "Saluna Studio" };

const QUESTIONS = [
  { label: "What should I order?", href: "/ask?q=LOW_STOCK" },
  { label: "How much Mocha 5.3 is left?", href: "/ask?q=CURRENT_STOCK&product=p_mocha53" },
  { label: "Which products cost the most this week?", href: "/ask?q=USAGE_COST&period=THIS_WEEK" },
  { label: "What was wasted recently?", href: "/ask?q=WASTE_SUMMARY" },
];

export default async function HomePage() {
  const session = await getCurrentSession();
  const d = await getDashboard(getDb(), session.id);
  const attention = d.stockHealth.filter((i) => i.status === "ORDER_SOON");
  const health = [...attention, ...d.stockHealth.filter((i) => i.status !== "ORDER_SOON")].slice(0, Math.max(5, attention.length));

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[1.9rem] font-extrabold leading-tight tracking-tight sm:text-[2.25rem]">Welcome to Saluna Studio</h1>
        <p className="mt-1.5 text-lg text-muted-strong">Here&apos;s what needs your attention today.</p>
        <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-sage-strong bg-sage px-4 py-3 text-[0.95rem] text-charcoal sm:flex-row sm:items-center sm:justify-between">
          <p>
            <span className="font-bold text-forest">Sample salon.</span> Try it:{" "}
            <Link href="/entry" className="font-semibold text-forest underline underline-offset-2">
              make an entry
            </Link>
            , check it, confirm, and watch stock and Things to do change.
          </p>
          <Link href="/" className="shrink-0 font-semibold text-forest underline underline-offset-2">
            What is BoloStock?
          </Link>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          {/* Main action */}
          <section aria-labelledby="hero-title" className="relative overflow-hidden rounded-[1.5rem] bg-forest p-6 text-white sm:p-7">
            <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-forest-soft/60 blur-2xl" />
            <div aria-hidden className="pointer-events-none absolute -bottom-24 right-24 size-48 rounded-full bg-amber/20 blur-3xl" />
            <div aria-hidden className="pointer-events-none absolute bottom-6 right-6 hidden h-10 items-center gap-[4px] opacity-40 sm:flex">
              {[0.4, 0.8, 0.55, 1, 0.65, 0.35, 0.9, 0.5, 0.75, 0.45].map((h, i) => (
                <span key={i} className="w-[4px] rounded-full bg-white" style={{ height: `${h * 100}%` }} />
              ))}
            </div>
            <div className="relative">
            <p className="label-caps text-white/75">Say it. Track it. Know what to do next.</p>
            <h2 id="hero-title" className="mt-2 text-2xl font-extrabold tracking-tight sm:text-[1.7rem]">
              Your stock, made simple.
            </h2>
            <p className="mt-2 max-w-md text-[1.02rem] text-white/90">
              Tell us what came in, what was used, or what was wasted. We&apos;ll keep the records and show you where your money is going.
            </p>
            <Link href="/entry" className="btn mt-5 w-full bg-white text-lg text-forest hover:bg-sage sm:w-auto sm:px-7">
              <Mic className="size-5" aria-hidden /> Make an entry
            </Link>
            </div>
          </section>

          {/* Overview numbers */}
          <section aria-label="Overview" className="grid grid-cols-3 gap-2 sm:gap-3">
            <Link href="/stock" className="card min-w-0 p-3 hover:border-forest sm:p-4">
              <p className="text-3xl font-extrabold text-forest">{d.productsTracked}</p>
              <p className="mt-1 text-sm font-semibold text-muted-strong">Products tracked</p>
            </Link>
            <Link href="/todo" className="card min-w-0 p-3 hover:border-forest sm:p-4">
              <p className={`text-3xl font-extrabold ${d.thingsToCheck > 0 ? "text-amber-ink" : "text-forest"}`} data-testid="things-to-check">{d.thingsToCheck}</p>
              <p className="mt-1 text-sm font-semibold text-muted-strong">Things to do</p>
            </Link>
            <Link href="/ask?q=USAGE_COST&period=THIS_WEEK" className="card min-w-0 p-3 hover:border-forest sm:p-4">
              <p className="text-xl font-extrabold text-forest sm:text-3xl" data-testid="week-cost">{formatRupees(d.week.cost)}</p>
              <p className="mt-1 text-sm font-semibold text-muted-strong">Product cost, last 7 days</p>
            </Link>
          </section>

          <MoneyWatch data={d.moneyWatch} />

          {/* Priority insight */}
          <section aria-labelledby="priority-title">
            <SectionTitle
              id="priority-title"
              action={
                d.thingsToCheck > 1 ? (
                  <Link href="/todo" className="btn-quiet btn">
                    See all {d.thingsToCheck}
                  </Link>
                ) : null
              }
            >
              What needs attention
            </SectionTitle>
            {d.priority ? (
              <InsightCardView card={d.priority} compact />
            ) : (
              <EmptyState title="Nothing needs your attention right now.">Every product is above its order level and no waste was recorded this week.</EmptyState>
            )}
          </section>

          <section aria-labelledby="health-title" className="card p-5 sm:p-6">
            <SectionTitle
              id="health-title"
              action={
                <Link href="/stock" className="btn-quiet btn">
                  All stock
                </Link>
              }
            >
              Stock levels
            </SectionTitle>
            <StockHealth items={health} />
          </section>
        </div>

        <div className="space-y-6">
          <section aria-labelledby="activity-title" className="card p-3 sm:p-4">
            <div className="px-2 pt-2">
              <SectionTitle
                id="activity-title"
                action={
                  <Link href="/activity" className="btn-quiet btn">
                    See all activity
                  </Link>
                }
              >
                Recent activity
              </SectionTitle>
            </div>
            {d.recentActivity.length ? (
              <ul className="divide-y divide-line">
                {d.recentActivity.map((item) => (
                  <ActivityRow key={item.id} item={item} showDate />
                ))}
              </ul>
            ) : (
              <p className="p-3 text-muted-strong">No entries yet.</p>
            )}
          </section>

          {/* On phones Ask is in the bottom bar, so this card is desktop only to keep Home short. */}
          <section aria-labelledby="ask-title" className="hidden rounded-[1.25rem] border border-sage-strong bg-sage p-5 sm:p-6 lg:block">
            <h2 id="ask-title" className="flex items-center gap-2 text-lg font-bold text-forest">
              <MessageCircleQuestion className="size-5" aria-hidden /> Ask BoloStock
            </h2>
            <p className="mt-1 text-charcoal">Get a quick answer from your own stock records.</p>
            <ul className="mt-4 space-y-2">
              {QUESTIONS.map((q) => (
                <li key={q.href}>
                  <Link href={q.href} className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-surface px-4 py-2 font-semibold text-charcoal hover:bg-oat">
                    &ldquo;{q.label}&rdquo;
                    <ArrowRight className="size-4 shrink-0 text-forest" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="spend-title" className="card p-5 sm:p-6">
            <SectionTitle id="spend-title">Where your product money went</SectionTitle>
            <p className="-mt-2 mb-4 text-sm text-muted-strong">
              Recorded use from {formatDateKey(d.week.from)} to {formatDateKey(d.week.to)}
            </p>
            {d.spendByCategory.length ? (
              <SpendChart
                data={d.spendByCategory}
                summary={`${d.week.topCategory!.category} was the largest recorded product cost in the last 7 days (${formatRupees(d.week.topCategory!.cost)} of ${formatRupees(d.week.cost)}).`}
              />
            ) : (
              <p className="text-muted-strong">We don&apos;t have enough information yet. No product use was recorded in the last 7 days.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
