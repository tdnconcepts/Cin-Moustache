import Link from "next/link";
import { Logo } from "./Logo";
import type { TFunction } from "@/i18n";

export function SiteFooter({ t, year, simulated }: { t: TFunction; year: number; simulated: boolean }) {
  return (
    <footer className="mt-auto bg-night text-cream">
      <div className="sprockets text-cream" aria-hidden="true" />
      <div className="container-page grid gap-10 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo label={t("nav.home")} light />
          <p className="mt-4 max-w-sm text-cream/75">{t("footer.about")}</p>
          <Link href="/creer" className="btn btn-primary mt-6">
            {t("common.cta")}
          </Link>
        </div>
        <nav aria-label={t("footer.explore")}>
          <h2 className="font-sans text-sm font-bold uppercase tracking-[0.14em] text-apricot">{t("footer.explore")}</h2>
          <ul className="mt-4 space-y-3 text-cream/85">
            <li><Link className="hover:text-cream hover:underline" href="/#aventures">{t("nav.adventures")}</Link></li>
            <li><Link className="hover:text-cream hover:underline" href="/#comment">{t("nav.how")}</Link></li>
            <li><Link className="hover:text-cream hover:underline" href="/#questions">{t("nav.faq")}</Link></li>
          </ul>
        </nav>
        <nav aria-label={t("footer.legalTitle")}>
          <h2 className="font-sans text-sm font-bold uppercase tracking-[0.14em] text-apricot">{t("footer.legalTitle")}</h2>
          <ul className="mt-4 space-y-3 text-cream/85">
            <li><Link className="hover:text-cream hover:underline" href="/mentions-legales">{t("footer.legal")}</Link></li>
            <li><Link className="hover:text-cream hover:underline" href="/conditions-de-vente">{t("footer.terms")}</Link></li>
            <li><Link className="hover:text-cream hover:underline" href="/confidentialite">{t("footer.privacy")}</Link></li>
          </ul>
        </nav>
      </div>
      <div className="border-t border-cream/10">
        <div className="container-page flex flex-col gap-2 py-6 text-sm text-cream/60 md:flex-row md:items-center md:justify-between">
          <p>{t("footer.rights", { year })}</p>
          {simulated && <p className="text-apricot">{t("footer.dev")}</p>}
        </div>
      </div>
    </footer>
  );
}
