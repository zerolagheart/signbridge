import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Instrument_Serif } from "next/font/google";

import { FeltDefs } from "@/components/felt";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

import "./globals.css";

const sans = Instrument_Sans({ variable: "--font-instrument-sans", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "SignBridge — Real-time ASL interpreter", template: "%s · SignBridge" },
  description:
    "Sign in front of your camera and SignBridge turns recognised ASL into natural sentences, translates them, and speaks them aloud. Video never leaves your device.",
};

export const viewport: Viewport = {
  themeColor: "#fbf5f2",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <FeltDefs />
        <a
          href="#main"
          className="sr-only-focusable fixed top-3 left-3 z-[100] rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
        >
          Skip to main content
        </a>
        <TooltipProvider>
          <SiteHeader />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
        </TooltipProvider>
        <Toaster theme="light" position="bottom-center" />
      </body>
    </html>
  );
}
