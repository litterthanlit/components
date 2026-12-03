import Link from "next/link";
import { cn, Container } from "@/design-system";
import { site } from "@/site.config";
import { Logo } from "./logo";

const portfolio = site.links.portfolio;

// Same domain, different apps (multi-zones): plain <a> for litt.design routes,
// next/link for Studies so navigation inside this app stays client-side.
const navLink =
  "rounded-sm text-body text-muted underline decoration-transparent decoration-1 underline-offset-4 transition-[color,text-decoration-color] duration-(--duration-exit) hover:text-ink hover:decoration-line-strong hover:duration-(--duration-enter)";
const activeLink =
  "rounded-sm text-body text-ink underline decoration-transparent decoration-1 underline-offset-4 transition-[color,text-decoration-color] duration-(--duration-exit) hover:decoration-line-strong hover:duration-(--duration-enter)";

export function SiteHeader({ current = false, compactShort = false }: { current?: boolean; compactShort?: boolean }) {
  return (
    /* No z-index here: a stacking context traps Logo's mix-blend-mode and reveals its box. */
    <header className="shrink-0 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]">
      {/* Mirrors litt.design's section-shell so crossing into /studies never shifts the bar. */}
      <div className={cn("mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-5 py-5 md:px-8 lg:px-12", compactShort && "short:py-1.5")}>
        <a href={portfolio} aria-label="litt.design" className="shrink-0 rounded-md">
          <Logo className={cn("h-auto w-16 sm:w-20", compactShort && "short:w-10")} />
        </a>
        <nav aria-label="Primary" className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1 sm:gap-x-6">
          <a href={`${portfolio}/#work`} className={navLink}>
            Work
          </a>
          <a href={`${portfolio}/services`} className={navLink}>
            Services
          </a>
          <a href={`${portfolio}/art`} className={navLink}>
            Art
          </a>
          <Link href="/" aria-current={current ? "page" : undefined} className={activeLink}>
            Studies
          </Link>
          <a href={`${portfolio}/systems/`} className={navLink}>
            Systems
          </a>
        </nav>
      </div>
    </header>
  );
}

const quietLink =
  "text-muted transition-colors duration-(--duration-exit) hover:text-ink hover:duration-(--duration-enter)";

const footerLinks = [
  { href: site.links.x, label: "X" },
  { href: site.links.linkedin, label: "LinkedIn" },
  { href: site.links.contra, label: "Contra" },
  { href: site.links.github, label: "GitHub" },
];

export function SiteFooter() {
  return (
    <footer className="mt-auto">
      <Container className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3 pb-12 pt-32 text-body">
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {footerLinks.map((link) => (
            <li key={link.label}>
              <a href={link.href} target="_blank" rel="noreferrer" className={quietLink}>
                {link.label}
              </a>
            </li>
          ))}
        </ul>
        <a href={`mailto:${site.email}`} className={quietLink}>
          {site.email}
        </a>
      </Container>
    </footer>
  );
}
