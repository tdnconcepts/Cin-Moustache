"use client";

/** Studio d'aventures — version de transition (éditeur historique), remplacée par le studio complet. */
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { SPECIES } from "@/lib/types";
import { Status, useLoad, type Any } from "../ui";

const th = "px-3 py-2 text-left text-xs font-bold uppercase tracking-wide text-ink-soft";
const td = "px-3 py-2.5 align-top";
const small = "btn !min-h-10 !px-4 !py-1.5 !text-sm";
function Title({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-display text-[1.75rem] font-semibold">{children}</h1>
      {aside}
    </div>
  );
}
function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty?: boolean }) {
  return (
    <div className="cc-card overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse">
        <thead className="border-b border-ink/10"><tr>{head.map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-ink/5">{children}</tbody>
      </table>
      {empty && <p className="p-6 text-center text-ink-soft">Rien à afficher pour le moment.</p>}
    </div>
  );
}
function Badge({ value }: { value: string }) {
  return <Status value={value} />;
}

// ───────────────────────── Aventures ─────────────────────────
const EMPTY_TEMPLATE = {
  id: null, slug: "", category: "epopees", status: "draft", sort: 100, featured: false, custom: false, idealForGroups: false,
  translations: { fr: { title: "", tagline: "", description: "" } }, posterUrl: "", videoUrl: "",
  species: [...SPECIES], minAnimals: 1, maxAnimals: 3,
  production: { durationSeconds: 20, aspectRatio: "9:16", resolution: "1080p", scenePrompt: "", wardrobe: "", musicMood: "" },
};

export function Studio() {
  const { data, reload } = useLoad<Any>("/api/admin/templates");
  const [editing, setEditing] = useState<Any | null>(null);
  if (!data) return <p>Chargement…</p>;
  if (editing) return <TemplateEditor initial={editing} categories={data.categories} done={() => { setEditing(null); reload(); }} />;
  const label = (id: string) => data.categories.find((c: Any) => c.id === id)?.labels.fr ?? id;
  return (
    <>
      <Title aside={<button type="button" className={`${small} btn-primary`} onClick={() => setEditing(EMPTY_TEMPLATE)}>Nouvelle aventure</button>}>Aventures</Title>
      <Table head={["", "Titre", "Catégorie", "Animaux", "État", "Mise en avant", ""]}>
        {data.templates.map((t: Any) => (
          <tr key={t.id}>
            <td className={td}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {t.posterUrl ? <img src={t.posterUrl} alt="" className="h-16 w-9 rounded-md object-cover" /> : <span className="block h-16 w-9 rounded-md bg-cream-deep" />}
            </td>
            <td className={td}><strong>{t.translations.fr?.title}</strong><span className="block text-xs text-ink-soft">{t.slug}{t.custom ? " · sur mesure" : ""}</span></td>
            <td className={td}>{label(t.category)}</td>
            <td className={`${td} tabular-nums`}>{t.minAnimals}–{t.maxAnimals}</td>
            <td className={td}><Badge value={t.status === "published" ? "published" : "draft"} /></td>
            <td className={td}>{t.featured ? "Oui" : "—"}</td>
            <td className={td}><button type="button" className={`${small} btn-ghost`} onClick={() => setEditing(structuredClone(t))}>Modifier</button></td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function TemplateEditor({ initial, categories, done }: { initial: Any; categories: Any[]; done: () => void }) {
  const [t, setT] = useState<Any>(initial);
  const [production, setProduction] = useState(JSON.stringify(initial.production, null, 2));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (patch: Any) => setT((cur: Any) => ({ ...cur, ...patch }));
  const setFr = (patch: Any) => setT((cur: Any) => ({ ...cur, translations: { ...cur.translations, fr: { ...cur.translations.fr, ...patch } } }));
  const ERR: Record<string, string> = {
    template_slug_invalid: "Identifiant invalide : lettres minuscules, chiffres et tirets uniquement.",
    template_slug_taken: "Cet identifiant est déjà utilisé.",
    template_title_required: "Le titre est obligatoire.",
    template_species_required: "Choisissez au moins une espèce.",
    template_media_invalid: "Adresse de média invalide : utilisez un chemin /media/... ou envoyez un fichier.",
    template_in_use: "Cette aventure a déjà été commandée : dépubliez-la plutôt que de la supprimer.",
    media_invalid: "Fichier refusé : image (JPEG, PNG, WebP) ou vidéo MP4 uniquement.",
    media_too_large: "Fichier trop lourd (60 Mo maximum).",
  };
  const fail = (e: unknown) => setError(ERR[e instanceof ApiError ? e.code : ""] ?? "Enregistrement impossible.");

  // Champs du film lus et écrits directement dans la configuration de production (JSON).
  const prod: Any = (() => {
    try {
      return JSON.parse(production || "{}");
    } catch {
      return null;
    }
  })();
  const setProd = (patch: Any) => {
    if (!prod) return setError("Corrigez d'abord la configuration de production (JSON invalide).");
    const next = { ...prod, ...patch };
    for (const k of Object.keys(patch)) if (patch[k] === "" || patch[k] === null) delete next[k];
    setProduction(JSON.stringify(next, null, 2));
  };
  const uploadReference = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await api<{ url: string }>("/api/admin/media", { form });
      setProd({ referenceVideoUrl: r.url });
    } catch (e) {
      fail(e);
    }
  };

  const upload = async (field: "posterUrl" | "videoUrl", file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await api<{ url: string }>("/api/admin/media", { form });
      set({ [field]: r.url });
    } catch (e) {
      fail(e);
    }
  };

  const save = async (status?: string) => {
    setBusy(true);
    setError("");
    try {
      let prod: unknown;
      try {
        prod = JSON.parse(production || "{}");
      } catch {
        setError("La configuration de production n'est pas un JSON valide.");
        return;
      }
      const payload = { ...t, status: status ?? t.status, production: prod };
      await api(t.id ? `/api/admin/templates/${t.id}` : "/api/admin/templates", { method: t.id ? "PUT" : "POST", body: payload });
      done();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const L = ({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) => (
    <label className="block">
      <span className="font-bold">{label}</span>
      {hint && <span className="block text-sm text-ink-soft">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
  const f = "field !min-h-11 !py-2 !text-[0.95rem]";

  return (
    <>
      <button type="button" className="mb-3 font-bold underline" onClick={done}>← Toutes les aventures</button>
      <Title>{t.id ? `Modifier « ${initial.translations.fr?.title} »` : "Nouvelle aventure"} <Badge value={t.status === "published" ? "published" : "draft"} /></Title>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="space-y-4 rounded-2xl bg-white p-6 shadow-[var(--shadow-soft)]">
          <h2 className="text-[1.2rem] font-semibold">Présentation (français)</h2>
          {L({ label: "Titre", children: <input className={f} value={t.translations.fr.title} onChange={(e) => setFr({ title: e.target.value })} /> })}
          {L({ label: "Accroche", hint: "Une phrase courte affichée sous le titre.", children: <input className={f} value={t.translations.fr.tagline} onChange={(e) => setFr({ tagline: e.target.value })} /> })}
          {L({ label: "Description", children: <textarea className={`${f} min-h-24`} value={t.translations.fr.description} onChange={(e) => setFr({ description: e.target.value })} /> })}
          <div className="grid gap-4 sm:grid-cols-2">
            {L({ label: "Identifiant (slug)", hint: "Sert aux adresses et aux dossiers de médias.", children: <input className={f} value={t.slug} onChange={(e) => set({ slug: e.target.value })} placeholder="ex. roi-des-pistes" /> })}
            {L({ label: "Catégorie", children: (
              <select className={f} value={t.category} onChange={(e) => set({ category: e.target.value })}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.labels.fr}</option>)}
              </select>
            ) })}
            {L({ label: "Animaux : minimum", children: <input type="number" min={1} max={3} className={f} value={t.minAnimals} onChange={(e) => set({ minAnimals: Number(e.target.value) })} /> })}
            {L({ label: "Animaux : maximum", children: <input type="number" min={1} max={3} className={f} value={t.maxAnimals} onChange={(e) => set({ maxAnimals: Number(e.target.value) })} /> })}
            {L({ label: "Ordre d'affichage", hint: "Les plus petits nombres d'abord.", children: <input type="number" className={f} value={t.sort} onChange={(e) => set({ sort: Number(e.target.value) })} /> })}
          </div>
          <fieldset>
            <legend className="font-bold">Espèces acceptées</legend>
            <div className="mt-1.5 flex flex-wrap gap-4">
              {SPECIES.map((s) => (
                <label key={s} className="flex min-h-10 items-center gap-2">
                  <input type="checkbox" className="h-5 w-5" checked={t.species.includes(s)} onChange={(e) => set({ species: e.target.checked ? [...t.species, s] : t.species.filter((x: string) => x !== s) })} />
                  {{ cat: "Chat", dog: "Chien", rabbit: "Lapin", other: "Autre" }[s]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            {([["featured", "Mise en avant sur l'accueil"], ["idealForGroups", "Idéale à plusieurs"], ["custom", "Aventure « sur mesure » (texte libre du client)"]] as const).map(([k, label]) => (
              <label key={k} className="flex min-h-10 items-center gap-2">
                <input type="checkbox" className="h-5 w-5" checked={t[k]} onChange={(e) => set({ [k]: e.target.checked })} /> {label}
              </label>
            ))}
          </div>
          <fieldset className="space-y-4 rounded-xl border border-ink/10 p-4">
            <legend className="px-1 font-bold">Film</legend>
            {L({ label: "Durée du film (secondes)", hint: "Magi-2 : de 4 à 30 s, 0,10 $ par seconde.", children: (
              <input type="number" min={4} max={30} className={`${f} max-w-32`} value={prod?.durationSeconds ?? 20} onChange={(e) => setProd({ durationSeconds: Number(e.target.value) })} />
            ) })}
            {L({ label: "Mise en scène (prompt, en anglais de préférence)", hint: "Ce que fait l'animal, le décor, la caméra. L'identité de l'animal vient des photos du client : ne le décrivez pas.", children: (
              <textarea className={`${f} min-h-24`} value={prod?.scenePrompt ?? ""} onChange={(e) => setProd({ scenePrompt: e.target.value })} />
            ) })}
            {L({ label: "Vidéo de référence (aventure-vidéo, facultatif)", hint: "Une scène toute faite : le film en reprend la mise en scène et remplace l'animal par celui du client. MP4, 2 à 30 s.", children: (
              <input className={f} value={prod?.referenceVideoUrl ?? ""} onChange={(e) => setProd({ referenceVideoUrl: e.target.value })} placeholder="/api/media/….mp4 ou /media/templates/…/….mp4" />
            ) })}
            <div className="flex flex-wrap items-center gap-3">
              <input type="file" accept="video/mp4" aria-label="Envoyer une vidéo de référence" onChange={(e) => uploadReference(e.target.files?.[0])} />
              {t.videoUrl && <button type="button" className={`${small} btn-ghost`} onClick={() => setProd({ referenceVideoUrl: t.videoUrl })}>Utiliser le clip d&apos;aperçu</button>}
            </div>
            {prod?.referenceVideoUrl && <video key={prod.referenceVideoUrl} src={prod.referenceVideoUrl} className="w-28 rounded-xl" muted loop playsInline controls preload="metadata" />}
          </fieldset>
          {L({ label: "Configuration de production (JSON)", hint: "Transmise telle quelle au pipeline de génération : mise en scène, costumes, musique, durée…", children: <textarea className={`${f} min-h-48 font-mono !text-[0.85rem]`} spellCheck={false} value={production} onChange={(e) => setProduction(e.target.value)} /> })}
        </section>

        <section className="space-y-5 rounded-2xl bg-white p-6 shadow-[var(--shadow-soft)]">
          <h2 className="text-[1.2rem] font-semibold">Médias d&apos;aperçu</h2>
          <div className="flex gap-4">
            <div className="poster w-28 flex-none !rounded-xl !shadow-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {t.posterUrl && <img src={t.posterUrl} alt="" />}
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              {L({ label: "Affiche (image 9:16)", children: <input className={f} value={t.posterUrl ?? ""} onChange={(e) => set({ posterUrl: e.target.value })} placeholder="/media/templates/…/poster.webp" /> })}
              <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Envoyer une affiche" onChange={(e) => upload("posterUrl", e.target.files?.[0])} />
            </div>
          </div>
          <div className="flex gap-4">
            <div className="poster w-28 flex-none !rounded-xl !shadow-none">
              {t.videoUrl && <video key={t.videoUrl} src={t.videoUrl} muted loop playsInline controls preload="metadata" />}
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              {L({ label: "Clip d'aperçu (MP4 vertical, court)", children: <input className={f} value={t.videoUrl ?? ""} onChange={(e) => set({ videoUrl: e.target.value })} placeholder="/media/templates/…/preview.mp4" /> })}
              <input type="file" accept="video/mp4" aria-label="Envoyer un clip" onChange={(e) => upload("videoUrl", e.target.files?.[0])} />
            </div>
          </div>
          {error && <p role="alert" className="rounded-xl bg-[#fbe4e1] px-4 py-3 font-semibold text-danger">{error}</p>}
          <div className="flex flex-wrap gap-3 border-t border-ink/10 pt-5">
            <button type="button" className={`${small} btn-primary`} disabled={busy} onClick={() => save()}>Enregistrer</button>
            {t.status === "published" ? (
              <button type="button" className={`${small} btn-ghost`} disabled={busy} onClick={() => save("draft")}>Dépublier</button>
            ) : (
              <button type="button" className={`${small} btn-ghost`} disabled={busy} onClick={() => save("published")}>Enregistrer et publier</button>
            )}
            {t.id && (
              <button
                type="button"
                className={`${small} text-danger underline`}
                disabled={busy}
                onClick={async () => {
                  try {
                    await api(`/api/admin/templates/${t.id}`, { method: "DELETE" });
                    done();
                  } catch (e) {
                    fail(e);
                  }
                }}
              >
                Supprimer
              </button>
            )}
          </div>
        </section>
      </div>
    </>
  );
}

