import Link from "next/link";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  ArrowRight,
  CalendarPlus,
  CalendarClock,
  Check,
  ClipboardCheck,
  Hand,
  Mic,
  PackageMinus,
  PencilLine,
  Play,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import { getDashboard } from "@/lib/analytics/views";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { formatRupees } from "@/lib/format";
import { Logo } from "@/components/layout/logo";
import { HeroStory } from "@/components/landing/hero-story";
import { Reveal } from "@/components/landing/reveal";
import { ResultBand } from "@/components/landing/result-band";
import { ConceptFilm } from "@/components/landing/concept-film";
import { ProductDemoVideo } from "@/components/landing/product-demo-video";
import { PRODUCT_DEMO } from "@/components/landing/videos";
import { ShelfIllustration } from "@/components/landing/shelf-illustration";

export const dynamic = "force-dynamic";
export const metadata = { title: { absolute: "BoloStock: run your salon stock, just say it" } };

async function liveSnapshot() {
  try {
    const session = await getCurrentSession();
    const d = await getDashboard(getDb(), session.id);
    return { products: d.productsTracked, todo: d.thingsToCheck, money: d.moneyWatch.total };
  } catch {
    return null;
  }
}

/** The product demo's captions as plain text, so the video can be read as well as watched. */
async function demoTranscript(): Promise<string[]> {
  try {
    const vtt = await readFile(path.join(process.cwd(), "public", PRODUCT_DEMO.captions), "utf8");
    return vtt
      .split(/\n\s*\n/)
      .map((cue) => cue.split("\n").filter((l) => l && !l.includes("-->") && l !== "WEBVTT").join(" ").trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** A sentence ready to send in the live demo (never sent for you). */
const tryIt = (sentence: string) => `/demo?say=${encodeURIComponent(sentence)}`;

const PROBLEMS = [
  { icon: Hand, title: "Hands are busy", text: "Stylists are mid-service. Nobody stops to open an app and type what they used." },
  { icon: PencilLine, title: "Entries get missed", text: "So the record drifts from the shelf, and nobody knows what is really left." },
  { icon: TriangleAlert, title: "Shortages hit appointments", text: "You find out bleach is short when the client is already in the chair, and the supplier takes three days." },
];

const STEPS = [
  { icon: Mic, title: "Speak", text: "Say it the way you would tell a colleague: “We used 40 grams of bleach powder.”" },
  { icon: ClipboardCheck, title: "Review", text: "BoloStock shows what it understood: the product, the amount, the cost. Fix anything that's wrong." },
  { icon: ShieldCheck, title: "Confirm", text: "Nothing changes until you press Confirm. Every change is kept in your history." },
  { icon: CalendarClock, title: "See the impact", text: "Stock updates, and tomorrow's appointments are checked again: 80 g left, 100 g needed, about 20 g short." },
];

const USE_CASES = [
  { icon: CalendarPlus, title: "Add tomorrow's bookings", sentence: "Add three hair colour appointments tomorrow at 11, 2 and 5.", text: "Each booking is shown with its time before it's added, and tomorrow's needs update." },
  { icon: PackageMinus, title: "Record what we used", sentence: "We used 40 grams of bleach powder.", text: "One sentence, several products at once. Packs convert for you: 1 tin is 500 g." },
  { icon: CalendarClock, title: "Can I handle tomorrow?", sentence: "Can I handle all tomorrow's appointments?", text: "Booked services against recorded stock, product by product, with the gap in grams." },
  { icon: TriangleAlert, title: "What is running low?", sentence: "What is running low?", text: "Products that will run out before your supplier can deliver, and which bookings are at risk." },
  { icon: ShoppingBag, title: "What should I buy?", sentence: "What should I buy?", text: "Suggested amounts from how fast you really use each product and how long the supplier takes." },
  { icon: Users, title: "Can I take another appointment?", sentence: "Can I take another lightening appointment tomorrow?", text: "A what-if answer before you say yes. Nothing is booked." },
];

const TEAM = [
  { name: "Hasmitha Rangaswamy", role: "Student, Mesa School of Business" },
  { name: "Sathish Babu", role: "Student, Mesa School of Business" },
  { name: "Sai Darshan", role: "Business Analyst, Jar Gold" },
];

export default async function LandingPage() {
  const [snapshot, transcript] = await Promise.all([liveSnapshot(), demoTranscript()]);

  return (
    <div className="min-h-dvh bg-oat text-charcoal">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-oat/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="BoloStock">
            <Logo compact />
          </Link>
          <nav aria-label="Page" className="hidden items-center gap-6 text-sm font-semibold text-muted-strong md:flex">
            <a href="#see-it" className="hover:text-forest">Watch the demo</a>
            <a href="#how" className="hover:text-forest">How it works</a>
            <a href="#use-cases" className="hover:text-forest">What you can do</a>
          </nav>
          <Link href="/demo" className="btn btn-primary min-h-11 px-4 text-sm sm:text-base" data-testid="header-demo">
            Try the live demo
          </Link>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <div className="dot-grid relative overflow-hidden">
          <section className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-[1.15fr_1fr] lg:pb-20 lg:pt-16">
            <div>
              <p className="label-caps text-forest-soft">Voice-first stock for salons</p>
              <h1 className="mt-3 text-[2.5rem] font-extrabold leading-[1.04] tracking-tight sm:text-[3rem] lg:text-[3.25rem]">
                Run your salon stock.
                <span className="block text-forest">Just say it.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-strong sm:text-xl">
                Keep track of what you use, check tomorrow&apos;s appointments, and know what to buy. All by speaking.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/demo" className="btn btn-primary px-6 text-lg" data-testid="hero-demo">
                  Try the live demo <ArrowRight className="size-5" aria-hidden />
                </Link>
                <a href="#see-it" className="btn btn-secondary px-6 text-lg" data-testid="hero-watch">
                  <Play className="size-5 fill-current" aria-hidden /> Watch {PRODUCT_DEMO.clock} demo
                </a>
              </div>
              <Link
                href={tryIt("Can I handle all tomorrow's appointments?")}
                className="group mt-6 inline-flex max-w-full items-center gap-3 rounded-full border border-line bg-surface py-2 pl-2 pr-4 shadow-sm hover:border-forest"
                data-testid="hero-example"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-forest text-white">
                  <Mic className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 text-[0.98rem]">
                  Try saying <span className="font-semibold text-forest">&ldquo;Can I handle all tomorrow&apos;s appointments?&rdquo;</span>
                </span>
              </Link>
              <p className="mt-3 text-sm text-muted-strong">No sign-up. A sample salon is ready for you.</p>
            </div>
            <HeroStory />
          </section>
        </div>

        {/* Product demo: the real app, recorded on the live site */}
        <section id="see-it" aria-labelledby="see-it-title" className="scroll-mt-20 border-t border-line bg-surface">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:py-16">
            <div className="flex flex-col gap-2 text-center">
              <p className="label-caps text-forest-soft">Product demo · {PRODUCT_DEMO.spoken}</p>
              <h2 id="see-it-title" className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                See BoloStock in action
              </h2>
              <p className="mx-auto max-w-xl text-lg text-muted-strong">Four spoken commands. One problem spotted before tomorrow.</p>
            </div>
            <div className="mt-8">
              <ProductDemoVideo />
            </div>
            <p className="mx-auto mt-4 max-w-2xl text-center text-sm text-muted-strong">
              Recorded on the live site with real spoken commands: bookings added, a check on tomorrow, a stock update confirmed and saved, and what to order next.
            </p>
            {transcript.length > 0 && (
              <details className="mx-auto mt-4 max-w-2xl rounded-2xl border border-line bg-oat px-4 py-3 text-sm" data-testid="demo-transcript">
                <summary className="cursor-pointer font-semibold text-forest">Read the transcript</summary>
                <ul className="mt-3 space-y-1.5 text-muted-strong">
                  {transcript.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </details>
            )}
            <div className="mt-6 flex justify-center">
              <Link href="/demo" className="btn btn-primary px-6" data-testid="see-it-demo">
                Try the live demo <ArrowRight className="size-5" aria-hidden />
              </Link>
            </div>
          </div>
        </section>

        <ResultBand />

        {/* Problem */}
        <section id="problem" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.1fr]">
              <Reveal>
                <p className="label-caps text-coral-ink">The problem</p>
                <h2 className="mt-2 max-w-xl text-3xl font-extrabold tracking-tight sm:text-4xl">Busy salons lose track of shared stock.</h2>
                <p className="mt-3 max-w-lg text-lg text-muted-strong">
                  Many people take small amounts from the same shelf all day. The record falls behind, and a shortage only shows up when it
                  disrupts an appointment.
                </p>
              </Reveal>
              <Reveal delay={150}>
                <div className="rounded-[1.75rem] border border-line bg-surface p-3 shadow-[0_30px_60px_-40px_rgba(25,77,67,0.35)]">
                  <ShelfIllustration />
                </div>
              </Reveal>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {PROBLEMS.map((p, i) => (
                <Reveal key={p.title} delay={i * 120}>
                  <div className="h-full rounded-[1.25rem] border border-line bg-surface p-6">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-coral">
                      <p.icon className="size-6 text-coral-ink" aria-hidden />
                    </span>
                    <h3 className="mt-4 text-lg font-bold">{p.title}</h3>
                    <p className="mt-1.5 text-muted-strong">{p.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <Reveal>
              <p className="label-caps text-forest-soft">How it works</p>
              <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">Speak, review, confirm. Then see what it means.</h2>
            </Reveal>
            <ol className="relative mt-10 grid gap-6 md:grid-cols-4">
              <span aria-hidden className="absolute left-6 right-6 top-6 hidden h-0.5 bg-sage-strong md:block" />
              {STEPS.map((s, i) => (
                <Reveal key={s.title} delay={i * 120}>
                  <li className="relative">
                    <span className="relative z-10 flex size-12 items-center justify-center rounded-full bg-forest text-white">
                      <s.icon className="size-5" aria-hidden />
                    </span>
                    <h3 className="mt-4 text-lg font-bold">
                      {i + 1}. {s.title}
                    </h3>
                    <p className="mt-1.5 text-muted-strong">{s.text}</p>
                  </li>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* Use cases, each with a sentence ready to try */}
        <section id="use-cases" aria-labelledby="use-cases-title" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <Reveal>
              <p className="label-caps text-forest-soft">What you can do</p>
              <h2 id="use-cases-title" className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">
                Everyday salon questions, answered from your own records
              </h2>
              <p className="mt-3 max-w-2xl text-lg text-muted-strong">
                Tap a sentence to open the live demo with it ready. You send it yourself, by voice or by typing.
              </p>
            </Reveal>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {USE_CASES.map((u, i) => (
                <Reveal key={u.title} delay={(i % 3) * 100}>
                  <div className="flex h-full flex-col rounded-[1.25rem] border border-line bg-surface p-6">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-sage text-forest">
                      <u.icon className="size-6" aria-hidden />
                    </span>
                    <h3 className="mt-4 text-lg font-bold">{u.title}</h3>
                    <p className="mt-1.5 flex-1 text-muted-strong">{u.text}</p>
                    <Link
                      href={tryIt(u.sentence)}
                      className="mt-4 inline-flex items-start gap-2 rounded-2xl bg-oat p-3 text-[0.95rem] font-semibold text-forest hover:bg-sage"
                      data-testid="use-case-try"
                    >
                      <Mic className="mt-0.5 size-4 shrink-0" aria-hidden />
                      <span>&ldquo;{u.sentence}&rdquo;</span>
                    </Link>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section className="bg-forest text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-20">
            <Reveal>
              <p className="label-caps text-white/70">Why it helps</p>
              <p className="mt-3 inline-block rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-white/90">
                <span lang="hi">Bolo</span> means &ldquo;speak&rdquo; in Hindi.
              </p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">No new tool to learn. Just talk.</h2>
              <ul className="mt-6 space-y-3 text-lg text-white/90">
                {[
                  { icon: ShieldCheck, text: "You stay in control. Nothing is saved until a person confirms." },
                  { icon: Receipt, text: "Every number can be checked: tap any alert to see how it was worked out." },
                  { icon: PencilLine, text: "Easy to fix. Corrections and undo keep the original in your history." },
                ].map((b) => (
                  <li key={b.text} className="flex gap-3">
                    <b.icon className="mt-1 size-5 shrink-0 text-white/80" aria-hidden /> {b.text}
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={150}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-[1.25rem] bg-white/10 p-5">
                  <p className="font-bold text-white/80">The usual way</p>
                  <ul className="mt-3 space-y-2.5 text-white/80">
                    {["Open an app", "Find each product", "Type amounts and units", "Repeat for every item", "Skip it when busy"].map((t) => (
                      <li key={t} className="flex gap-2">
                        <X className="mt-0.5 size-5 shrink-0 text-white/60" aria-hidden /> {t}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-[1.25rem] bg-white p-5 text-charcoal">
                  <p className="font-bold text-forest">With BoloStock</p>
                  <ul className="mt-3 space-y-2.5">
                    {["Say one sentence", "Several products at once", "Packs converted for you", "Check, confirm, done", "Anyone on the team can do it"].map((t) => (
                      <li key={t} className="flex gap-2">
                        <Check className="mt-0.5 size-5 shrink-0 text-forest" aria-hidden /> {t}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Concept film: the story behind the product (submitted on YouTube) */}
        <section aria-labelledby="story-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.15fr]">
            <div>
              <p className="label-caps text-muted-strong">Concept film</p>
              <h2 id="story-title" className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Why we built BoloStock
              </h2>
              <p className="mt-3 max-w-md text-lg text-muted-strong">The problem behind shared stock, and why we wanted a simpler way to manage it.</p>
            </div>
            <ConceptFilm />
          </div>
        </section>

        {/* Try it yourself */}
        <section id="demo" className="scroll-mt-20 px-4 pb-16 sm:px-6">
          <div className="mx-auto grid max-w-6xl gap-8 rounded-[2rem] bg-sage p-6 sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
            <div>
              <p className="label-caps text-forest">No sign-up</p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">Try it yourself</h2>
              <p className="mt-3 text-lg text-charcoal">
                Saluna Studio is a sample salon with 10 products, 4 stylists, tomorrow&apos;s bookings and 30 days of history. What you do there is
                real: real records and real calculations, in your own copy that nobody else sees. Reset it any time.
              </p>
              <Link href="/demo" className="btn btn-primary mt-6 w-full text-lg sm:w-auto sm:px-8" data-testid="demo-cta">
                Try the live demo <ArrowRight className="size-5" aria-hidden />
              </Link>
            </div>
            {snapshot && (
              <dl className="grid grid-cols-3 gap-3" data-testid="landing-snapshot">
                <div className="rounded-2xl bg-surface p-4">
                  <dt className="text-sm text-muted-strong">Products</dt>
                  <dd className="text-2xl font-extrabold text-forest">{snapshot.products}</dd>
                </div>
                <div className="rounded-2xl bg-surface p-4">
                  <dt className="text-sm text-muted-strong">Things to do</dt>
                  <dd className="text-2xl font-extrabold text-amber-ink">{snapshot.todo}</dd>
                </div>
                <div className="rounded-2xl bg-surface p-4">
                  <dt className="text-sm text-muted-strong">Needs a look</dt>
                  <dd className="text-2xl font-extrabold text-forest">{formatRupees(snapshot.money)}</dd>
                </div>
              </dl>
            )}
          </div>
        </section>

        {/* Team */}
        <section aria-labelledby="team-title" className="border-t border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <h2 id="team-title" className="text-center text-2xl font-extrabold tracking-tight">
              The team
            </h2>
            <ul className="mx-auto mt-6 grid max-w-4xl gap-4 sm:grid-cols-3">
              {TEAM.map((m) => (
                <li key={m.name} className="flex items-center gap-4 rounded-[1.25rem] border border-line bg-oat p-5">
                  <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-sage text-lg font-extrabold text-forest">
                    {m.name
                      .split(" ")
                      .map((w) => w[0])
                      .join("")}
                  </span>
                  <div>
                    <p className="font-bold">{m.name}</p>
                    <p className="text-sm text-muted-strong">{m.role}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-strong sm:flex-row sm:justify-between sm:px-6">
          <p>BoloStock · Built for Scaler × Wispr Flow: India Runs on Voice</p>
          <p>
            Saluna Studio and all its figures are sample data ·{" "}
            <a className="underline" href="https://github.com/Hasmitha0498/bolostock">
              Source code
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
