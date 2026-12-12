"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { SPECIES } from "@/lib/types";
import { Card, errorCode, euro, Field, Notice, PageHeader, Status, Tabs, useLoad, useNav, useToast, when, type Any } from "../ui";
import { JobTable } from "./Orders";

/** Production : essais de film (Magi-2) et suivi de toutes les générations. */
export function Production() {
  const [tab, setTab] = useState<"essais" | "jobs">("essais");
  return (
    <>
      <PageHeader title="Production" subtitle="Essais de film avec le vrai modèle, et suivi des générations." />
      <div className="mb-5"><Tabs tabs={[["essais", "Essais de film"], ["jobs", "Toutes les générations"]] as const} value={tab} onChange={setTab} /></div>
      {tab === "essais" ? <FilmTests /> : <AllJobs />}
    </>
  );
}

function AllJobs() {
  const nav = useNav();
  const { data } = useLoad<Any>("/api/admin/jobs", 3000);
  return data ? <JobTable jobs={data.jobs} openOrder={(id) => nav.go("orders", { order: id })} /> : <p>Chargement…</p>;
}

const SPECIES_LABEL: Record<string, string> = { cat: "Chat", dog: "Chien", rabbit: "Lapin", other: "Autre" };
const ERR: Record<string, string> = {
  photos_required: "Ajoutez au moins une photo de l'animal.",
  too_many_photos: "10 photos maximum.",
  photo_invalid: "Une des photos n'a pas pu être lue.",
  photo_too_large: "Photo trop lourde (25 Mo maximum).",
  media_invalid: "Vidéo illisible : envoyez un MP4 ou un MOV.",
  media_too_large: "Vidéo trop lourde (300 Mo maximum).",
  custom_prompt_required: "Décrivez la scène, ou choisissez une aventure qui a une mise en scène.",
  generation_budget_reached: "Plafond de dépense atteint (GENERATION_BUDGET_USD). Relevez-le dans .env.local puis redémarrez le site.",
  generation_not_configured: "Clé FAL_KEY absente de .env.local.",
};

function FilmTests() {
  const toast = useToast();
  const { data, reload } = useLoad<Any>("/api/admin/production/magi", 5000);
  const [slug, setSlug] = useState("");
  const [seconds, setSeconds] = useState<number | null>(null);
  const [prompt, setPrompt] = useState("");
  const [useScene, setUseScene] = useState(true);
  const [useTplVideo, setUseTplVideo] = useState(true);
  const [species, setSpecies] = useState("cat");
  const [name, setName] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!data) return <p>Chargement…</p>;
  const c = data.config;
  const tpl = data.templates.find((x: Any) => x.slug === slug);
  const duration = seconds ?? tpl?.durationSeconds ?? 10;
  const costUsd = c.real ? Math.min(c.maxSeconds, Math.max(c.minSeconds, duration)) * c.usdPerSecond : 0;
  const left = c.budgetUsd - c.spentUsd;

  const launch = async () => {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      photos.forEach((p) => form.append("photos", p));
      if (video) form.append("video", video);
      form.append("templateSlug", slug);
      form.append("durationSeconds", String(duration));
      form.append("prompt", prompt);
      form.append("useTemplatePrompt", String(useScene));
      form.append("useTemplateVideo", String(useTplVideo));
      form.append("species", species);
      form.append("name", name);
      await api("/api/admin/production/magi/test", { form });
      toast(c.real ? "Essai envoyé. Comptez 5 à 15 minutes." : "Essai simulé lancé.", "ok");
      reload();
    } catch (e) {
      setError(ERR[errorCode(e)] ?? `Envoi impossible (${errorCode(e)}).`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <Card title="Nouvel essai">
        <div className="space-y-4">
          {!c.real && <Notice tone="warn">Mode simulation : le film du test sera le clip provisoire, rien n&apos;est envoyé ni dépensé. Pour utiliser Magi-2, voir docs/PRODUCTION-MAGI2.md.</Notice>}
          {c.real && !c.ready && <Notice tone="bad">{c.problem}</Notice>}
          {c.real && c.ready && (
            <Notice tone="info">
              Magi-2 actif. Dépensé par le site : {c.spentUsd.toFixed(2)} $ sur un plafond de {c.budgetUsd.toFixed(2)} $ (reste {left.toFixed(2)} $).
              {" "}Les commandes du site utilisent Magi-2 {c.scope === "all" ? "pour tout le monde" : "seulement si elles sont payées depuis ce PC"}.
            </Notice>
          )}

          <Field label="Photos de l'animal (1 à 10)" hint="Visage net et corps entier de préférence.">
            <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" multiple onChange={(e) => setPhotos(Array.from(e.target.files ?? []).slice(0, 10))} />
            {photos.length > 0 && <span className="mt-1 block text-sm text-ink-soft">{photos.length} photo(s)</span>}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Espèce">
              <select className="field" value={species} onChange={(e) => setSpecies(e.target.value)}>
                {SPECIES.map((s) => <option key={s} value={s}>{SPECIES_LABEL[s]}</option>)}
              </select>
            </Field>
            <Field label="Prénom (facultatif)"><input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} /></Field>
          </div>

          <Field label="Aventure" hint="Reprend sa mise en scène, sa durée et sa vidéo de référence.">
            <select className="field" value={slug} onChange={(e) => { setSlug(e.target.value); setSeconds(null); }}>
              <option value="">Aucune (texte libre seulement)</option>
              {data.templates.map((x: Any) => <option key={x.slug} value={x.slug}>{x.title}{x.hasReferenceVideo ? " · vidéo de référence" : ""}</option>)}
            </select>
          </Field>
          {tpl && (
            <div className="space-y-2 rounded-xl bg-cream-deep/60 p-3 text-sm">
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-5 w-5" checked={useScene} onChange={(e) => setUseScene(e.target.checked)} /> <span>Utiliser la mise en scène de l&apos;aventure{tpl.scenePrompt ? <span className="block text-ink-soft">« {tpl.scenePrompt.slice(0, 160)}{tpl.scenePrompt.length > 160 ? "…" : ""} »</span> : <span className="block text-ink-soft">(vide pour cette aventure)</span>}</span></label>
              {tpl.hasReferenceVideo && <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={useTplVideo} onChange={(e) => setUseTplVideo(e.target.checked)} /> Reprendre la vidéo de référence de l&apos;aventure</label>}
            </div>
          )}

          <Field label="Vidéo de l'animal (facultatif)" hint="Une vraie vidéo à garder telle quelle : seule l'action décrite change. 2 à 30 s.">
            <input type="file" accept="video/mp4,video/quicktime" onChange={(e) => setVideo(e.target.files?.[0] ?? null)} />
          </Field>
          <Field label="Texte libre" hint="Ce que l'animal doit faire (en anglais de préférence). Ajouté à la mise en scène de l'aventure.">
            <textarea className="field min-h-24" value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={1500} placeholder="ex. The cat does a backflip and lands on the sofa." />
          </Field>
          <Field label={`Durée : ${duration} s`} hint={`De ${c.minSeconds} à ${c.maxSeconds} s.`}>
            <input type="range" className="w-full" min={c.minSeconds} max={c.maxSeconds} step={1} value={duration} onChange={(e) => setSeconds(Number(e.target.value))} />
          </Field>

          {error && <p role="alert" className="rounded-xl bg-[#fbe4e1] px-4 py-3 font-semibold text-danger">{error}</p>}
          <button type="button" className="btn btn-primary w-full" disabled={busy || photos.length === 0 || (c.real && !c.ready)} onClick={launch}>
            {busy ? "Envoi…" : c.real ? `Lancer l'essai · ≈ ${costUsd.toFixed(2)} $` : "Lancer l'essai simulé"}
          </button>
        </div>
      </Card>

      <div className="space-y-4">
        {data.tests.length === 0 && <Card><p className="text-ink-soft">Aucun essai pour le moment.</p></Card>}
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(15rem,1fr))]">
          {data.tests.map((j: Any) => (
            <div key={j.id} className="cc-card flex flex-col gap-2 p-3">
              {j.resultUrl ? (
                <video src={j.resultUrl} className="aspect-[9/16] w-full rounded-xl bg-black object-cover" controls loop playsInline preload="metadata" />
              ) : (
                <div className="grid aspect-[9/16] w-full place-items-center rounded-xl bg-cream-deep text-center text-sm text-ink-soft">
                  {j.status === "failed" ? "Échec" : j.status === "queued" ? "En file d'attente…" : `En cours… ${Math.round(j.progress * 100)} %`}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Status value={j.status} />
                <span className="font-bold">{j.info?.seconds} s</span>
                <span className="text-ink-soft">{j.provider}{j.simulated ? " (simulé)" : ""}</span>
              </div>
              <p className="text-sm">
                {j.info?.template ?? "Texte libre"}
                {j.info?.referenceVideo === "edit" ? " · vidéo de l'animal" : j.info?.referenceVideo === "template" ? " · vidéo de l'aventure" : ""}
                {" · "}{j.info?.photos} photo(s)
              </p>
              {j.info?.prompt && <p className="text-sm text-ink-soft">« {j.info.prompt} »</p>}
              {j.errorCode && <p className="text-sm text-danger">{j.errorCode}{j.errorMessage ? ` : ${j.errorMessage}` : ""}</p>}
              <p className="mt-auto text-xs text-ink-soft">{when(j.createdAt)} · {euro(j.actualCostCents ?? j.estimatedCostCents)}{j.info?.by ? ` · ${j.info.by}` : ""}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
