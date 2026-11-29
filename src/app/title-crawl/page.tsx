import type { Metadata } from "next";
import { TitleCrawlFullscreen } from "@/registry/components/title-crawl";

export const metadata: Metadata = {
  title: "Perspective Playground",
  description:
    "Full-viewport 3D gridded perspective chamber with draggable yellow focus plane, 3-wall continuous wrap, and morphable ellipsoid orb (outside and inside).",
};

/** Full-viewport perspective chamber & morphable orb playground, outside the player plate. */
export default function TitleCrawlPage() {
  return <TitleCrawlFullscreen />;
}
