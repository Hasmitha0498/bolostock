import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  BadgeIndianRupee,
  ClipboardList,
  Ear,
  Hammer,
  Hotel,
  MessageCircleQuestion,
  Mic,
  PencilLine,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Sparkle,
  TrafficCone,
  Users,
  UtensilsCrossed,
  X,
  Check,
} from "lucide-react";
import { getDashboard } from "@/lib/analytics/views";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { getVoiceStatus } from "@/lib/integrations/voice";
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
export const metadata = { title: { absolute: "BoloStock: know what you can deliver before tomorrow begins" } };

async function liveSnapshot() {
  try {
    const session = await getCurrentSession();
    const d = await getDashboard(getDb(), session.id);
    return { products: d.productsTracked, todo: d.thingsToCheck, money: d.moneyWatch.total };
  } catch {
    return null;
  }
}

const PROBLEMS = [
  { icon: Users, title: "Many hands, one shelf", text: "Several people dip into the same colour, developer and serum all day long." },
  { icon: PencilLine, title: "Nobody stops to write it down", text: "Forms and stock apps take too long in the middle of a service, so entries get skipped." },
  { icon: BadgeIndianRupee, title: "So money leaks quietly", text: "Orders come too late or too big, waste goes unnoticed, and nobody knows what a service really costs." },
];

const STEPS = [
  { n: "1", title: "Say it", text: "“Priya used 40 grams of bleach powder for service 218.”" },
  { n: "2", title: "Check it", text: "BoloStock shows what it understood. Nothing is saved until you confirm." },
  { n: "3", title: "It's recorded", text: "Bleach powder goes from 120 g to 80 g, with its cost added to service 218." },
  { n: "4", title: "See tomorrow", text: "Two lightening appointments need about 100 g. You're about 20 g short, so you know what to check today." },
];

const GAINS = [
  { icon: CalendarClock, title: "See tomorrow's problem today", text: "Booked services are checked against recorded stock, so a shortage shows up before the customer arrives." },
  { icon: ShoppingBag, title: "Order before you run out", text: "Based on how fast you really use each product and how long your supplier takes." },
  { icon: MessageCircleQuestion, title: "Ask before you say yes", text: "“Can we take one more appointment?” A what-if answer, without booking anything." },
  { icon: BadgeIndianRupee, title: "See where money leaks", text: "Waste and slow-moving stock, in rupees, from your own records." },
  { icon: Receipt, title: "Know what each service costs", text: "Product cost for every service, worked out automatically." },
  { icon: ClipboardList, title: "Catch missed entries", text: "A service with nothing recorded gets flagged while it's still fresh." },
  { icon: Ear, title: "Catch misheard numbers", text: "If an amount is far from normal, BoloStock asks you to check before saving." },
];

const TEAM = [
  { name: "Hasmitha Rangaswamy", role: "Student, Mesa School of Business" },
  { name: "Sathish Babu", role: "Student, Mesa School of Business" },
  { name: "Sai Darshan", role: "Business Analyst, Jar Gold" },
];

const INDUSTRIES = [
  { icon: Sparkle, label: "Salons and spas" },
  { icon: Hammer, label: "Workshops and garages" },
  { icon: Hotel, label: "Hotels and housekeeping" },
  { icon: TrafficCone, label: "Construction sites" },
  { icon: UtensilsCrossed, label: "Cafés and kitchens" },
];

export default async function LandingPage() {
  const [snapshot, voice] = [await liveSnapshot(), await getVoiceStatus()];
  const voiceLive = voice.live.available;

  return (
    <div className="min-h-dvh bg-oat text-charcoal">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-line/70 bg-oat/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" aria-label="BoloStock">
            <Logo compact />
          </Link>
          <nav aria-label="Page" className="hidden items-center gap-6 text-sm font-semibold text-muted-strong md:flex">
            <a href="#see-it" className="hover:text-forest">See it in action</a>
            <a href="#problem" className="hover:text-forest">The problem</a>
            <a href="#how" className="hover:text-forest">How it works</a>
            <a href="#results" className="hover:text-forest">What you get</a>
          </nav>
          <Link href="/demo" className="btn btn-primary min-h-11 px-4 text-sm sm:text-base" data-testid="header-demo">
            Open the demo
          </Link>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <div className="dot-grid relative overflow-hidden">
        <section className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:pb-24 lg:pt-16">
          <div>
            <p className="label-caps text-forest-soft">Voice-first stock tracking for small businesses</p>
            <h1 className="mt-3 text-[2.4rem] font-extrabold leading-[1.05] tracking-tight sm:text-[2.75rem] lg:text-[2.85rem] xl:text-[3rem]">
              Know what you can deliver
              <span className="block text-forest">before tomorrow begins.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted-strong sm:text-xl">
              Tell BoloStock what was used, in one sentence. It keeps the stock record and checks it against tomorrow&apos;s bookings,
              so you see a shortage while there is still time to act.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link href="/demo" className="btn btn-primary px-6 text-lg" data-testid="hero-demo">
                Open the salon demo <ArrowRight className="size-5" aria-hidden />
              </Link>
              <a href="#how" className="btn btn-secondary px-6 text-lg">
                See how it works
              </a>
            </div>
            <p className="mt-3 text-sm text-muted-strong">No sign-up. A sample salon is ready for you.</p>
          </div>
          <HeroStory />
        </section>
        </div>

        {/* Product demo: the real app, recorded on the live site */}
        <section id="see-it" aria-labelledby="see-it-title" className="scroll-mt-20 border-t border-line bg-surface">
          <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:py-16">
            <div className="flex flex-col gap-2 text-center">
              <p className="label-caps text-forest-soft">Product demo · {PRODUCT_DEMO.seconds} seconds</p>
              <h2 id="see-it-title" className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                See BoloStock in action
              </h2>
              <p className="mx-auto max-w-xl text-lg text-muted-strong">One spoken stock update. One problem spotted before tomorrow.</p>
            </div>
            <div className="mt-8">
              <ProductDemoVideo />
            </div>
            <p className="mx-auto mt-4 max-w-2xl text-center text-sm text-muted-strong">
              Recorded on the live site. The spoken lines use an AI-generated voice; everything after it, from understanding the sentence to
              the saved entry and tomorrow&apos;s plan, is the real app. Waiting time is sped up.
            </p>
            <div className="mt-6 flex justify-center">
              <Link href="/demo" className="btn btn-primary px-6" data-testid="see-it-demo">
                Try the live salon demo <ArrowRight className="size-5" aria-hidden />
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
                <h2 className="mt-2 max-w-xl text-3xl font-extrabold tracking-tight sm:text-4xl">Shared stock leaks money quietly.</h2>
                <p className="mt-3 max-w-lg text-lg text-muted-strong">
                  In a salon, a dozen small amounts leave the shelf every day. Nobody writes them down, so nobody knows what is really left or where the money went.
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
                  <div className="h-full rounded-[1.25rem] border border-line bg-surface p-6 transition hover:-translate-y-0.5 hover:shadow-[0_20px_40px_-28px_rgba(25,77,67,0.45)]">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-coral">
                      <p.icon className="size-6 text-coral-ink" aria-hidden />
                    </span>
                    <h3 className="mt-4 text-lg font-bold">{p.title}</h3>
                    <p className="mt-1.5 text-muted-strong">{p.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>

            {/* Concept film: the story behind the product (submitted on YouTube) */}
            <div className="mt-14 grid items-center gap-8 lg:grid-cols-[1fr_1.15fr]" aria-labelledby="story-title">
              <div>
                <p className="label-caps text-muted-strong">Concept film</p>
                <h3 id="story-title" className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Why we built BoloStock
                </h3>
                <p className="mt-3 max-w-md text-lg text-muted-strong">
                  The problem behind shared stock, and why we wanted a simpler way to manage it.
                </p>
              </div>
              <ConceptFilm />
            </div>
          </div>
        </section>

        {/* Why voice */}
        <section className="bg-forest text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-20">
            <Reveal>
              <p className="label-caps text-white/70">Why voice</p>
              <p className="mt-3 inline-block rounded-full bg-white/10 px-3 py-1 text-sm font-semibold text-white/90">
                <span lang="hi">Bolo</span> means &ldquo;speak&rdquo; in Hindi. That&apos;s the whole idea.
              </p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">No new tool to learn. Just talk.</h2>
              <p className="mt-4 max-w-lg text-lg text-white/85">
                Your team already knows how to say what they did. BoloStock understands the products, amounts and units in one sentence,
                and turns it into a clean record, even with busy hands in the middle of a service.
              </p>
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
                    {["Tap and say one sentence", "Several products at once", "Packs converted for you: 2 tubes = 200 g", "Check, confirm, done", "Anyone on the team can do it"].map((t) => (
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

        {/* How it works */}
        <section id="how" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <Reveal>
              <p className="label-caps text-forest-soft">How it works</p>
              <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">From one sentence to a better decision</h2>
            </Reveal>
            <ol className="relative mt-10 grid gap-6 md:grid-cols-4">
              <span aria-hidden className="absolute left-6 right-6 top-6 hidden h-0.5 bg-sage-strong md:block" />
              {STEPS.map((s, i) => (
                <Reveal key={s.n} delay={i * 120}>
                  <li className="relative">
                    <span className="relative z-10 flex size-12 items-center justify-center rounded-full bg-forest text-lg font-extrabold text-white">{s.n}</span>
                    <h3 className="mt-4 text-lg font-bold">{s.title}</h3>
                    <p className="mt-1.5 text-muted-strong">{s.text}</p>
                  </li>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* What you get */}
        <section id="results" className="scroll-mt-20 border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <Reveal>
              <p className="label-caps text-forest-soft">What you get</p>
              <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">Every entry feeds tomorrow&apos;s decisions</h2>
              <p className="mt-3 max-w-2xl text-lg text-muted-strong">
                The more your team says, the clearer the picture gets. Each alert explains what happened, why it matters and what to do.
              </p>
            </Reveal>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {GAINS.map((g, i) => (
                <Reveal key={g.title} delay={(i % 3) * 100}>
                  <div className="h-full rounded-[1.25rem] border border-line bg-surface p-6 transition hover:-translate-y-0.5 hover:border-forest/40 hover:shadow-[0_20px_40px_-28px_rgba(25,77,67,0.45)]">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-sage text-forest">
                      <g.icon className="size-6" aria-hidden />
                    </span>
                    <h3 className="mt-4 text-lg font-bold">{g.title}</h3>
                    <p className="mt-1.5 text-muted-strong">{g.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Demo */}
        <section id="demo" className="scroll-mt-20">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <div className="grid gap-10 rounded-[2rem] bg-sage p-6 sm:p-10 lg:grid-cols-[1fr_1fr]">
              <Reveal>
                <p className="label-caps text-forest">Live demo</p>
                <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">See it working in a salon</h2>
                <p className="mt-3 text-lg text-charcoal">
                  Saluna Studio is a sample salon with 10 products, 4 stylists and 30 days of history. What you do there is real: real records and
                  real calculations, in your own copy that nobody else sees.
                </p>
                {snapshot && (
                  <dl className="mt-6 grid grid-cols-3 gap-3" data-testid="landing-snapshot">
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
              </Reveal>
              <Reveal delay={150}>
                <h3 className="text-lg font-bold">Try this in 2 minutes</h3>
                <ol className="mt-4 space-y-3">
                  {[
                    "Open the salon and see what needs attention.",
                    voiceLive ? "Tap Make an entry and say: “Priya used 40 grams of bleach powder for service 218.”" : "Tap Make an entry, then tap the example “Priya used 40 grams of bleach powder…”.",
                    "Check it and confirm. Bleach goes from 120 g to 80 g, and tomorrow's plan now shows about 20 g short.",
                    "Open Tomorrow's plan and try “What if we add one more?”",
                  ].map((t, i) => (
                    <li key={t} className="flex gap-3 rounded-2xl bg-surface p-4">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-bold text-white">{i + 1}</span>
                      <span>{t}</span>
                    </li>
                  ))}
                </ol>
                <Link href="/demo" className="btn btn-primary mt-6 w-full text-lg sm:w-auto sm:px-8" data-testid="demo-cta">
                  <Mic className="size-5" aria-hidden /> Open the salon demo
                </Link>
                {!voiceLive && (
                  <p className="mt-3 text-sm text-muted-strong">
                    Voice key not set on this server. Tap an example and the entry is filled in for you, with the same checks.
                  </p>
                )}
              </Reveal>
            </div>
          </div>
        </section>

        {/* Trust */}
        <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { icon: ShieldCheck, title: "You stay in control", text: "Voice suggests the entry. A person checks and confirms it." },
              { icon: Receipt, title: "Numbers you can check", text: "Tap any alert to see exactly how it was worked out." },
              { icon: PencilLine, title: "Easy to fix", text: "Corrections keep the original in your history." },
            ].map((t) => (
              <div key={t.title} className="flex gap-4 rounded-[1.25rem] border border-line bg-surface p-5">
                <t.icon className="size-6 shrink-0 text-forest" aria-hidden />
                <div>
                  <h3 className="font-bold">{t.title}</h3>
                  <p className="mt-1 text-muted-strong">{t.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Beyond salons */}
        <section className="border-t border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 text-center sm:px-6">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Salon today. Any shared shelf tomorrow.</h2>
            <p className="mx-auto mt-2 max-w-xl text-muted-strong">Wherever several people use the same supplies, the same sentence works.</p>
            <ul className="mt-6 flex flex-wrap justify-center gap-2.5">
              {INDUSTRIES.map((x) => (
                <li key={x.label} className="flex items-center gap-2 rounded-full border border-line bg-oat px-4 py-2 font-semibold">
                  <x.icon className="size-4 text-forest" aria-hidden /> {x.label}
                </li>
              ))}
            </ul>
            <Link href="/demo" className="btn btn-primary mt-8 px-8 text-lg">
              Open the salon demo <ArrowRight className="size-5" aria-hidden />
            </Link>
          </div>
        </section>

        {/* Team */}
        <section aria-labelledby="team-title" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 id="team-title" className="text-center text-2xl font-extrabold tracking-tight sm:text-3xl">
            The team
          </h2>
          <ul className="mx-auto mt-6 grid max-w-4xl gap-4 sm:grid-cols-3">
            {TEAM.map((m) => (
              <li key={m.name} className="flex items-center gap-4 rounded-[1.25rem] border border-line bg-surface p-5">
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
