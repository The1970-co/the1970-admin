import type { Viewport } from "next";
import MobileViewportShell from "@/components/mobile/MobileViewportShell";
import MobilePushBootstrap from "@/components/mobile/MobilePushBootstrap";
import MobileStocktakeOnlyGuard from "@/components/mobile/MobileStocktakeOnlyGuard";

// Scope edge-to-edge safe-area metadata to mobile routes only.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  return (
    <MobileViewportShell>
      <MobilePushBootstrap />
      <MobileStocktakeOnlyGuard />
      {children}
    </MobileViewportShell>
  );
}
