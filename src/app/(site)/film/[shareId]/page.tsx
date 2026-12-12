import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Icon } from "@/components/Icon";
import { createT, getMessages } from "@/i18n";
import { animalsOf, getOrderByShareId, latestJob } from "@/server/orders";
import { getTemplateRow, toTemplateView } from "@/server/templates";

export const metadata: Metadata = { title: getMessages().film.meta.title, robots: { index: false } };

/** Page publique d'un film partagé : uniquement la vidéo, et une invitation à créer le sien. */
export default function SharedFilmPage({ params }: { params: Promise<{ shareId: string }> }) {
  return (
    <div className="bg-night text-cream">
      <div className="container-page py-10 md:py-16">
        <Suspense fallback={<p className="py-24 text-center text-lg font-semibold text-cream/70">{getMessages().common.loading}</p>}>
          <Film params={params} />
        </Suspense>
      </div>
    </div>
  );
}

async function Film({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await params;
  const t = createT(getMessages());
  const order = getOrderByShareId(shareId);
  if (!order) return <p className="py-24 text-center text-xl font-semibold">{t("film.notFound")}</p>;

  const template = order.template_id ? getTemplateRow(order.template_id) : undefined;
  const view = template ? toTemplateView(template, order.locale) : null;
  const simulated = latestJob(order.id, "video")?.simulated === 1;
  const names = animalsOf(order.id).map((a) => a.name.trim()).filter(Boolean);
  const title =
    names.length && view
      ? t("film.title", { names: new Intl.ListFormat("fr", { type: "conjunction" }).format(names), adventure: view.title })
      : t("film.titleFallback");

  return (
    <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,22rem)_1fr] lg:gap-16">
      <div className="poster mx-auto w-full max-w-[21rem] ring-[6px] ring-night-soft">
        <video src={`/api/films/${shareId}`} controls playsInline loop preload="metadata" aria-label={title} />
        {order.watermark === 1 && (
          <span className="pointer-events-none absolute right-3 top-3 z-10 font-display text-[1.05rem] font-semibold text-white/80 drop-shadow-[0_1px_3px_rgb(0_0_0/0.7)]">
            {t("order.ready.watermark")}
          </span>
        )}
      </div>
      <div>
        <h1 className="text-[2.2rem] font-semibold md:text-[3.2rem]">{title}</h1>
        <p className="mt-4 text-[1.15rem] text-cream/75">{t("film.lead")}</p>
        {simulated && (
          <p className="mt-5 max-w-xl rounded-2xl bg-night-soft px-4 py-3 text-[0.9rem] text-cream/85">
            <span className="tag-sim">{t("common.simulation")}</span> <span className="mt-1 block">{t("film.simNote")}</span>
          </p>
        )}
        <p className="mt-10 font-display text-[1.5rem] font-semibold text-apricot">{t("film.ctaText")}</p>
        <Link href="/creer" className="btn btn-primary btn-lg mt-5">
          {t("film.cta")} <Icon name="arrow" />
        </Link>
      </div>
    </div>
  );
}
