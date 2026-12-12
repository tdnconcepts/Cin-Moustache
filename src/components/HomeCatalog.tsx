"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";
import { useT } from "./I18nProvider";
import { VideoPoster } from "./VideoPoster";
import type { CatalogView } from "@/lib/types";

/** Catalogue de la page d'accueil : filtres par catégorie + affiches cliquables. */
export function HomeCatalog({ catalog }: { catalog: CatalogView }) {
  const t = useT();
  const [category, setCategory] = useState<string>("all");
  const [expanded, setExpanded] = useState(false);
  const list = catalog.templates.filter((tpl) => category === "all" || tpl.category === category);
  // On montre d'abord 8 affiches pour garder une page courte ; le reste s'ouvre d'un geste.
  const collapsible = category === "all" && !expanded && list.length > 8;
  const shown = collapsible ? list.slice(0, 8) : list;
  return (
    <div>
      <div className="scroll-row -mx-5 px-5 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label={t("home.catalog.filters")}>
        <button type="button" className="chip" aria-pressed={category === "all"} onClick={() => setCategory("all")}>
          {t("home.catalog.all")}
        </button>
        {catalog.categories.map((c) => (
          <button key={c.id} type="button" className="chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
        {shown.map((tpl) => (
          <li key={tpl.id} className="animate-rise">
            <VideoPoster poster={tpl.posterUrl} video={tpl.videoUrl} alt={tpl.title} className="lift !rounded-[1.25rem]">
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-wrap gap-1.5 p-3 pr-16">
                {tpl.custom && <span className="rounded-full bg-paper px-2.5 py-0.5 text-xs font-bold text-ink">{t("home.catalog.customBadge")}</span>}
                {tpl.idealForGroups && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-apricot px-2.5 py-0.5 text-xs font-bold text-ink">
                    <Icon name="users" size={13} /> {t("home.catalog.groups")}
                  </span>
                )}
              </div>
            </VideoPoster>
            <h3 className="mt-3 text-[1.2rem] font-semibold leading-tight">{tpl.title}</h3>
            <p className="mt-1 text-[0.95rem] leading-snug text-ink-soft">{tpl.tagline}</p>
            <Link
              href={`/creer?aventure=${tpl.slug}`}
              className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-bold text-apricot-deep underline-offset-4 hover:underline"
              aria-label={`${t("home.catalog.choose")} : ${tpl.title}`}
            >
              <span className="sm:hidden">{t("home.catalog.chooseShort")}</span>
              <span className="hidden sm:inline">{t("home.catalog.choose")}</span> <Icon name="arrow" size={18} />
            </Link>
          </li>
        ))}
      </ul>
      {collapsible && (
        <div className="mt-10 flex justify-center">
          <button type="button" className="btn btn-ghost" onClick={() => setExpanded(true)}>
            {t("home.catalog.showAll", { n: list.length })}
          </button>
        </div>
      )}
    </div>
  );
}
