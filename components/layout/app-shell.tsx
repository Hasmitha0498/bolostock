"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, History, House, ListChecks, MessageCircleQuestion, Mic, NotebookPen, Package } from "lucide-react";
import { ResetDemoButton } from "./reset-demo";
import { Logo } from "./logo";
import { AssistantProvider, TalkButton } from "@/components/voice/assistant";

const NAV = [
  { href: "/demo", label: "Home", icon: House, match: (p: string) => p === "/demo" },
  { href: "/entry", label: "Make an entry", icon: NotebookPen, match: (p: string) => p.startsWith("/entry") },
  { href: "/stock", label: "My stock", icon: Package, match: (p: string) => p.startsWith("/stock") },
  { href: "/todo", label: "Things to do", icon: ListChecks, match: (p: string) => p.startsWith("/todo") },
];

const SECONDARY = [
  { href: "/plan", label: "Tomorrow's plan", icon: CalendarClock, match: (p: string) => p.startsWith("/plan") },
  { href: "/activity", label: "Activity", icon: History, match: (p: string) => p.startsWith("/activity") },
  { href: "/ask", label: "Ask BoloStock", icon: MessageCircleQuestion, match: (p: string) => p.startsWith("/ask") },
];

function BusinessBadge() {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-bold text-charcoal">Saluna Studio</p>
      <span className="chip mt-0.5 bg-sage text-forest">Sample salon</span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  return (
    <AssistantProvider>
    <div className="min-h-dvh lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-72 lg:shrink-0 lg:flex-col lg:border-r lg:border-line lg:bg-surface lg:px-5 lg:py-6">
        <Link href="/" className="flex items-center gap-3 rounded-xl" aria-label="About BoloStock">
          <Logo />
        </Link>
        <div className="mt-6 rounded-2xl bg-oat p-4">
          <BusinessBadge />
        </div>
        <TalkButton className="btn btn-primary mt-6 w-full" testId="talk-sidebar" />
        <p className="mt-1.5 text-center text-xs text-muted-strong">Speak or type</p>
        <nav aria-label="Main" className="mt-6 flex flex-col gap-1">
          {NAV.map((item) => (
            <SideLink key={item.href} {...item} active={item.match(pathname)} />
          ))}
          <div className="my-3 border-t border-line" />
          {SECONDARY.map((item) => (
            <SideLink key={item.href} {...item} active={item.match(pathname)} />
          ))}
        </nav>
        <div className="mt-auto pt-6">
          <ResetDemoButton />
          <p className="mt-2 text-xs text-muted">All names and figures are sample data.</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line bg-oat/95 px-4 py-3 backdrop-blur lg:hidden">
          <Link href="/" aria-label="About BoloStock" className="shrink-0 rounded-xl">
            <Logo compact />
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            <div className="text-right">
              <BusinessBadge />
            </div>
            <ResetDemoButton compact />
          </div>
        </header>

        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">
          {children}
        </main>

        {/* Mobile bottom navigation */}
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <ul className="mx-auto grid max-w-md grid-cols-5 items-end px-1">
            {NAV.slice(0, 1).map((item) => (
              <BottomLink key={item.href} {...item} active={item.match(pathname)} />
            ))}
            <BottomLink {...NAV[2]} active={NAV[2].match(pathname)} />
            <BottomLink {...NAV[3]} active={NAV[3].match(pathname)} />
            <BottomLink {...SECONDARY[2]} label="Ask" active={SECONDARY[2].match(pathname)} />
            <li className="flex justify-center py-2">
              <TalkButton
                className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 rounded-2xl bg-forest px-1 py-2 text-[0.72rem] font-bold text-white"
                testId="talk-mobile"
              >
                <Mic className="size-5" aria-hidden />
                Talk
              </TalkButton>
            </li>
          </ul>
        </nav>
      </div>
    </div>
    </AssistantProvider>
  );
}

function SideLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof House; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-12 items-center gap-3 rounded-xl px-3 font-semibold ${
        active ? "bg-sage text-forest" : "text-charcoal hover:bg-oat"
      }`}
    >
      <Icon className="size-5" aria-hidden />
      {label}
    </Link>
  );
}

function BottomLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof House; active: boolean }) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-16 flex-col items-center justify-center gap-1 text-center text-[0.72rem] font-semibold leading-tight ${active ? "text-forest" : "text-muted-strong"}`}
      >
        <span className={`flex h-8 w-12 items-center justify-center rounded-full ${active ? "bg-sage" : ""}`}>
          <Icon className="size-5" aria-hidden />
        </span>
        {label}
      </Link>
    </li>
  );
}
