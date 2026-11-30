import { AppShell } from "@/components/layout/app-shell";

/** The sample salon app: sidebar on desktop, bottom bar on phones. */
export default function SalonLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
