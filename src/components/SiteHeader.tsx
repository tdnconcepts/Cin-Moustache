import Link from "next/link";
import { Logo } from "./Logo";
import type { TFunction } from "@/i18n";

export function SiteHeader({ t }: { t: TFunction }) {
  const links = [
    { href: "/#aventures", label: t("nav.adventures") },
    { href: "/#comment", label: t("nav.how") },
    { href: "/#questions", label: t("nav.faq") },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-ink/5 bg-cream/90 backdrop-blur-md">
      <a href="#contenu" className="btn btn-light sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50">
        {t("common.skipToContent")}
      </a>
      <div className="container-page flex h-[4.5rem] items-center justify-between gap-4">
        <Logo label={t("nav.home")} />
        <nav aria-label="Principale" className="hidden items-center gap-8 text-[0.98rem] font-semibold lg:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-md py-2 text-ink-soft transition-colors hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>
        <Link href="/creer" className="btn btn-primary !min-h-11 !px-5 !py-2 !text-[0.98rem] whitespace-nowrap">
          <span className="sm:hidden">{t("common.ctaShort")}</span>
          <span className="hidden sm:inline">{t("common.cta")}</span>
        </Link>
      </div>
    </header>
  );
}
