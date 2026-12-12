import type { Metadata } from "next";
import Link from "next/link";
import SiteLayout from "./(site)/layout";
import { Accent } from "@/components/Accent";
import { Icon } from "@/components/Icon";
import { createT, getMessages } from "@/i18n";

const t = createT(getMessages());

export const metadata: Metadata = { title: t("notFound.meta.title") };

/** Page introuvable, aux couleurs du site : un clap « Scène 404 » et deux sorties claires. */
export default function NotFound() {
  return (
    <SiteLayout>
      <section className="container-page py-16 text-center md:py-24">
        <div className="card mx-auto w-full max-w-xs -rotate-2 overflow-hidden">
          <div
            className="flex h-12 items-center justify-between bg-ink px-5 text-cream"
            style={{ backgroundImage: "repeating-linear-gradient(-55deg, transparent 0 22px, rgb(251 243 228 / 0.14) 22px 44px)" }}
          >
            <span className="text-sm font-bold uppercase tracking-[0.16em]">{t("notFound.scene")}</span>
            <Icon name="film" size={20} className="text-apricot" />
          </div>
          <p className="py-6 font-display text-[5rem] font-semibold italic leading-none text-apricot" aria-hidden="true">
            404
          </p>
        </div>
        <h1 className="mx-auto mt-10 max-w-2xl text-[2.2rem] font-semibold md:text-[3rem] [&_em]:block">
          <Accent text={t("notFound.title")} />
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-[1.12rem] text-ink-soft">{t("notFound.text")}</p>
        <div className="mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Link href="/creer" className="btn btn-primary btn-lg">
            {t("common.cta")} <Icon name="arrow" />
          </Link>
          <Link href="/" className="btn btn-ghost btn-lg">
            {t("notFound.home")}
          </Link>
        </div>
      </section>
    </SiteLayout>
  );
}
