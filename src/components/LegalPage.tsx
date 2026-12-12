import { createT, getMessages } from "@/i18n";

/** Gabarit des pages d'information. Le contenu juridique définitif reste à rédiger (voir docs/ROADMAP.md). */
export function LegalPage({ section }: { section: "mentions" | "terms" | "privacy" }) {
  const t = createT(getMessages());
  return (
    <article className="container-page max-w-3xl py-14 md:py-20">
      <h1 className="text-[2.2rem] font-semibold md:text-[3rem]">{t(`legal.${section}.title`)}</h1>
      <p className="mt-6 rounded-2xl bg-cream-deep px-4 py-3 font-semibold">{t("legal.draftNotice")}</p>
      <p className="mt-6 text-[1.1rem] text-ink-soft">{t(`legal.${section}.body`)}</p>
    </article>
  );
}
