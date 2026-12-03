import type { Viewport } from "next";
import { SiteHeader } from "@/components/gallery/site-header";

// The device runs edge to edge on phones and pads itself with the safe areas.
export const viewport: Viewport = { viewportFit: "cover" };

/**
 * The home page is the player, sitting beneath the shared litt.design header
 * so visitors can move between Studies and the rest of the site. The shell
 * locks to one viewport height so the player keeps its full-height frame.
 */
export default function DeviceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col">
      <div aria-hidden className="atmosphere pointer-events-none fixed inset-0 -z-10" />
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-ink px-3 py-1.5 text-body text-canvas focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Skip to content
      </a>
      <SiteHeader current compactShort />
      <main id="main" className="min-h-0 flex-1">
        {children}
      </main>
    </div>
  );
}
