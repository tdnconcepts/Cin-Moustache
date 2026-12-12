"use client";

/**
 * Centre de contrôle MyPetMovie : barre latérale + sections. L'état (section, objet ouvert) est dans l'adresse,
 * pour pouvoir envoyer un lien précis à un collègue (ex. /admin?s=lab&run=R0004).
 */
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Dashboard } from "./sections/Dashboard";
import { Finance } from "./sections/Finance";
import { Lab } from "./sections/Lab";
import { Marketing } from "./sections/Marketing";
import { Orders } from "./sections/Orders";
import { Production } from "./sections/Production";
import { SettingsSection } from "./sections/Settings";
import { Studio } from "./sections/Studio";
import { Team } from "./sections/Team";
import { ActorContext, Avatar, NavContext, NavIcon, ToastProvider, type ActorInfo, type Nav } from "./ui";

export const SECTIONS = [
  ["dashboard", "Tableau de bord"],
  ["orders", "Commandes"],
  ["production", "Production"],
  ["studio", "Studio d'aventures"],
  ["lab", "Laboratoire IA"],
  ["finance", "Finances"],
  ["marketing", "Marketing"],
  ["team", "Équipe"],
  ["settings", "Paramètres"],
] as const;
type SectionId = (typeof SECTIONS)[number][0];

export function ControlCenter({ actor }: { actor: ActorInfo }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);

  const nav: Nav = useMemo(() => {
    const params: Record<string, string> = {};
    search.forEach((v, k) => { if (k !== "s") params[k] = v; });
    const section = (SECTIONS.some(([id]) => id === search.get("s")) ? search.get("s") : "dashboard") as SectionId;
    const push = (s: string, p: Record<string, string>) => {
      const q = new URLSearchParams({ s, ...p });
      router.push(`${pathname}?${q}`, { scroll: false });
    };
    return {
      section,
      params,
      go: (s, p = {}) => { setMenuOpen(false); push(s, p); },
      set: (patch) => {
        const next = { ...params };
        for (const [k, v] of Object.entries(patch)) { if (v == null || v === "") delete next[k]; else next[k] = v; }
        push(section, next);
      },
    };
  }, [search, router, pathname]);

  const current = SECTIONS.find(([id]) => id === nav.section)!;

  return (
    <ActorContext.Provider value={actor}>
      <NavContext.Provider value={nav}>
        <ToastProvider>
          <div className="cc min-h-dvh bg-paper lg:grid lg:grid-cols-[15.5rem_1fr]">
            <a href="#cc-main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-cream focus:px-3 focus:py-2">Aller au contenu</a>
            {/* Barre latérale */}
            <aside className={`bg-night text-cream lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col ${menuOpen ? "flex flex-col" : ""}`}>
              <div className="flex items-center justify-between gap-2 px-5 py-4">
                <p className="font-display text-lg font-semibold leading-none">MyPet<span className="text-apricot">Movie</span><span className="mt-1 block font-sans text-[0.68rem] font-bold uppercase tracking-[0.16em] text-cream/55">Centre de contrôle</span></p>
                <button type="button" className="rounded-lg bg-cream/10 px-3 py-1.5 text-sm font-bold lg:hidden" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? "Fermer" : "Menu"}</button>
              </div>
              <nav aria-label="Centre de contrôle" className={`flex-1 space-y-0.5 overflow-y-auto px-3 pb-3 ${menuOpen ? "block" : "hidden lg:block"}`}>
                {SECTIONS.map(([id, label]) => (
                  <button key={id} type="button" className="cc-nav-link" aria-current={nav.section === id ? "page" : undefined} onClick={() => nav.go(id)}>
                    <NavIcon name={id} /> {label}
                  </button>
                ))}
              </nav>
              <div className={`border-t border-cream/10 px-4 py-3 text-sm ${menuOpen ? "block" : "hidden lg:block"}`}>
                <p className="flex items-center gap-2"><Avatar name={actor.name} /><span className="min-w-0 truncate font-bold">{actor.name}</span></p>
                <p className="mt-0.5 text-xs text-cream/55">{actor.role === "owner" ? "Propriétaire" : "Membre"}{actor.id === null ? " · session d'installation" : ""}</p>
                <div className="mt-2.5 flex gap-3 text-xs font-bold">
                  <Link href="/" className="text-cream/75 underline-offset-2 hover:text-cream hover:underline">Voir le site</Link>
                  <button type="button" className="text-cream/75 hover:text-cream" onClick={async () => { await api("/api/admin/logout", { method: "POST" }); router.refresh(); }}>Se déconnecter</button>
                </div>
              </div>
            </aside>

            <main id="cc-main" className="min-w-0 px-4 py-6 sm:px-8 lg:py-8" aria-label={current[1]}>
              <div className="mx-auto max-w-[90rem]">
                {nav.section === "dashboard" && <Dashboard />}
                {nav.section === "orders" && <Orders />}
                {nav.section === "production" && <Production />}
                {nav.section === "studio" && <Studio />}
                {nav.section === "lab" && <Lab />}
                {nav.section === "finance" && <Finance />}
                {nav.section === "marketing" && <Marketing />}
                {nav.section === "team" && <Team />}
                {nav.section === "settings" && <SettingsSection />}
              </div>
            </main>
          </div>
        </ToastProvider>
      </NavContext.Provider>
    </ActorContext.Provider>
  );
}
