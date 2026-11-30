import type { Metadata, Viewport } from "next";
import "@fontsource-variable/manrope";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "BoloStock: Say it. Track it. Know what to do next.", template: "%s | BoloStock" },
  description: "Your stock, made simple. Say what came in, what was used or what was wasted. BoloStock keeps the records and tells you what needs attention.",
  robots: { index: false },
};

export const viewport: Viewport = {
  themeColor: "#194D43",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className="h-full antialiased">
      <body className="min-h-full">
        {children}
      </body>
    </html>
  );
}
