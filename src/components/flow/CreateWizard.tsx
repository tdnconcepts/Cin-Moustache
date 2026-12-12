"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { useI18n } from "../I18nProvider";
import { FlowShell } from "./FlowShell";
import { api, ApiError, DRAFT_KEY } from "@/lib/api";
import { isCompatible } from "@/lib/catalog";
import { LIMITS, SPECIES, type AnimalView, type CatalogView, type OrderView, type Species, type TemplateView } from "@/lib/types";

type OrderResponse = { order: OrderView; token?: string };

/**
 * Étapes 1 et 2 du parcours : les animaux et leurs photos, puis le choix de l'aventure.
 * L'étape 1 avance un écran à la fois : « qui est-ce ? » puis « ses photos », pour chaque animal.
 * La commande (brouillon) n'est créée côté serveur qu'à la première action réelle, et son jeton
 * est gardé dans le navigateur pour pouvoir reprendre après un rechargement.
 */
export function CreateWizard() {
  const { t, list } = useI18n();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  // Étape 1 : l'animal affiché, et l'écran en cours pour lui. Le prénom et l'espèce ne partent qu'au clic sur « Continuer ».
  const [current, setCurrent] = useState(0);
  const [sub, setSub] = useState<"who" | "photos">("who");
  const [draftName, setDraftName] = useState("");
  const [draftSpecies, setDraftSpecies] = useState<Species>("cat");
  const [order, setOrder] = useState<OrderView | null>(null);
  const [catalog, setCatalog] = useState<CatalogView | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [category, setCategory] = useState("all");
  const [uploading, setUploading] = useState<Record<number, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const tokenRef = useRef<string | null>(null);
  const creating = useRef<Promise<string> | null>(null);
  // File d'attente : les actions partent une par une, pour que l'écran reflète toujours le dernier état du serveur.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const fail = useCallback((e: unknown) => setError(t(`errors.${e instanceof ApiError ? e.code : "unexpected"}`)), [t]);

  // Chargement initial : catalogue + reprise éventuelle d'un brouillon.
  useEffect(() => {
    let alive = true;
    (async () => {
      // Aventure éventuellement choisie depuis la page d'accueil (?aventure=...).
      const wanted = new URLSearchParams(window.location.search).get("aventure");
      const cat = api<{ catalog: CatalogView }>("/api/catalog")
        .then((r) => {
          if (!alive) return;
          setCatalog(r.catalog);
          const tpl = r.catalog.templates.find((x) => x.slug === wanted);
          if (tpl) setSelected((current) => current ?? tpl.id);
        })
        .catch(fail);
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        try {
          const r = await api<OrderResponse>(`/api/orders/${saved}`);
          if (r.order.status === "draft") {
            tokenRef.current = saved;
            if (alive) {
              setOrder(r.order);
              setSelected(r.order.template?.id ?? null);
              setPrompt(r.order.customPrompt ?? "");
              // Reprise : on revient sur le premier animal encore sans photo, sinon sur le dernier.
              const list = r.order.animals;
              const missing = list.findIndex((a) => a.photos.length === 0);
              const index = missing >= 0 ? missing : list.length - 1;
              const animal = list[index];
              if (animal) {
                setCurrent(index);
                setDraftName(animal.name);
                setDraftSpecies(animal.species);
                setSub(animal.photos.length > 0 || animal.name ? "photos" : "who");
              }
            }
          } else localStorage.removeItem(DRAFT_KEY);
        } catch {
          localStorage.removeItem(DRAFT_KEY);
        }
      }
      await cat;
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [fail]);

  const ensureToken = useCallback(async (): Promise<string> => {
    if (tokenRef.current) return tokenRef.current;
    creating.current ??= api<OrderResponse>("/api/orders", { method: "POST", body: { locale: "fr" } }).then((r) => {
      tokenRef.current = r.token!;
      localStorage.setItem(DRAFT_KEY, r.token!);
      setOrder(r.order);
      return r.token!;
    });
    try {
      return await creating.current;
    } finally {
      creating.current = null;
    }
  }, []);

  /** Exécute une action sur la commande et rafraîchit l'état. `animalId` "local" = premier animal pas encore créé. */
  const act = useCallback(
    (fn: (base: string, firstAnimalId: string) => Promise<OrderResponse>): Promise<boolean> => {
      const job = queue.current.then(async () => {
        setError(null);
        try {
          const token = await ensureToken();
          const base = `/api/orders/${token}`;
          const latest = (await api<OrderResponse>(base)).order;
          const r = await fn(base, latest.animals[0]?.id ?? "");
          setOrder(r.order);
          return true;
        } catch (e) {
          fail(e);
          return false;
        }
      });
      queue.current = job;
      return job;
    },
    [ensureToken, fail]
  );

  const animals: AnimalView[] = order?.animals.length ? order.animals : [{ id: "local", name: "", species: "cat", photos: [] }];
  const index = Math.min(current, animals.length - 1);
  const animal = animals[index];
  const resolveId = (id: string, first: string) => (id === "local" ? first : id);

  const addFiles = async (animalId: string, index: number, files: FileList | File[]) => {
    const images = Array.from(files).filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name));
    if (images.length === 0) return;
    const animal = animals.find((a) => a.id === animalId);
    const room = LIMITS.maxPhotosPerAnimal - (animal?.photos.length ?? 0);
    if (images.length > room) setError(t("errors.too_many_photos"));
    const batch = images.slice(0, Math.max(0, room));
    setUploading((u) => ({ ...u, [index]: (u[index] ?? 0) + batch.length }));
    for (const file of batch) {
      if (file.size > LIMITS.maxPhotoBytes) {
        setError(t("errors.photo_too_large"));
      } else {
        await act((base, first) => {
          const form = new FormData();
          form.append("file", file);
          return api<OrderResponse>(`${base}/animals/${resolveId(animalId, first)}/photos`, { form });
        });
      }
      setUploading((u) => ({ ...u, [index]: Math.max(0, (u[index] ?? 1) - 1) }));
    }
  };

  const busyUploading = Object.values(uploading).some((n) => n > 0);
  const names = animals.map((a) => a.name.trim()).filter(Boolean);
  const namesText = names.length ? new Intl.ListFormat("fr", { type: "conjunction" }).format(names) : "";

  const templates = catalog?.templates ?? [];
  const compatible = templates.filter((tpl) => isCompatible(tpl, animals));
  const hiddenCount = templates.length - compatible.length;
  const visible = compatible.filter((tpl) => category === "all" || tpl.category === category);
  const chosen = compatible.find((tpl) => tpl.id === selected) ?? null;
  const promptOk = !chosen?.custom || prompt.trim().length >= 10;

  // Quand l'aventure sur mesure est choisie, on amène le champ de description sous les yeux.
  const customChosen = step === 2 && Boolean(chosen?.custom);
  useEffect(() => {
    if (customChosen) document.getElementById("custom-prompt")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [customChosen]);

  const submit = async () => {
    if (!chosen || !tokenRef.current) return;
    setSubmitting(true);
    setError(null);
    try {
      const base = `/api/orders/${tokenRef.current}`;
      await api(`${base}/adventure`, { method: "PUT", body: { templateId: chosen.id, customPrompt: prompt } });
      await api(`${base}/preview`, { method: "POST" });
      const token = tokenRef.current;
      localStorage.removeItem(DRAFT_KEY);
      router.push(`/commande/${token}`);
    } catch (e) {
      fail(e);
      setSubmitting(false);
    }
  };

  const goStep = (n: 1 | 2) => {
    setError(null);
    setStep(n);
    window.scrollTo({ top: 0 });
  };

  if (!ready) {
    return (
      <FlowShell step={1}>
        <p className="container-page py-20 text-center text-lg font-semibold text-ink-soft" role="status">
          {t("common.loading")}
        </p>
      </FlowShell>
    );
  }

  const errorBox = error && (
    <p role="alert" className="mx-auto mb-5 flex max-w-3xl items-start gap-2 rounded-2xl bg-[#fbe4e1] px-4 py-3 font-semibold text-danger">
      <Icon name="alert" size={20} className="mt-0.5 flex-none" /> {error}
    </p>
  );

  // ───────────────────────── Étape 1 : les animaux, un écran à la fois ─────────────────────────
  if (step === 1) {
    /** Affiche un animal de la liste (celle de l'écran, ou celle qu'on vient de calculer). */
    const open = (i: number, to: "who" | "photos", list: AnimalView[] = animals) => {
      const target = list[i];
      setError(null);
      setCurrent(i);
      setDraftName(target?.name ?? "");
      setDraftSpecies(target?.species ?? "cat");
      setSub(to);
      window.scrollTo({ top: 0 });
    };

    // ── Écran « qui est-ce ? » : prénom et espèce ──
    if (sub === "who") {
      const saveWho = (e: React.FormEvent) => {
        e.preventDefault();
        const id = animal.id;
        if (draftName.trim() !== animal.name || draftSpecies !== animal.species) {
          act((base, first) => api(`${base}/animals/${resolveId(id, first)}`, { method: "PATCH", body: { name: draftName, species: draftSpecies } }));
        }
        setError(null);
        setSub("photos");
        window.scrollTo({ top: 0 });
      };
      // Retour depuis un animal tout juste ajouté (encore sans photo) : on l'annule.
      const backFromWho = async () => {
        if (animal.photos.length > 0) return open(index - 1, "photos");
        const id = animal.id;
        const rest = animals.filter((x) => x.id !== id);
        if (await act((base) => api(`${base}/animals/${id}`, { method: "DELETE" }))) open(rest.length - 1, "photos", rest);
      };
      return (
        <FlowShell
          step={1}
          footer={
            <>
              {index > 0 ? <BackButton label={t("common.back")} onClick={backFromWho} /> : <span />}
              <button type="submit" form="who-form" className="btn btn-primary flex-1 sm:flex-none">
                {t("common.continue")} <Icon name="arrow" />
              </button>
            </>
          }
        >
          <form id="who-form" onSubmit={saveWho} className="container-page pt-8 md:pt-14">
            <div className="mx-auto max-w-xl">
              <h1 className="text-[2.1rem] font-semibold md:text-[2.8rem]">{t(index === 0 ? "create.animals.title" : "create.animals.nextTitle")}</h1>
              <p className="mt-3 text-[1.1rem] text-ink-soft">{t(index === 0 ? "create.animals.whoLead" : "create.animals.nextLead")}</p>
              <div className="mt-6">{errorBox}</div>

              <label htmlFor="animal-name" className="mt-2 block text-[1.1rem] font-bold">
                {t("create.animals.nameLabel")} <span className="font-normal text-ink-soft">({t("create.animals.nameOptional")})</span>
              </label>
              <input
                id="animal-name"
                className="field mt-2"
                value={draftName}
                maxLength={30}
                autoComplete="off"
                enterKeyHint="next"
                placeholder={t("create.animals.namePlaceholder")}
                onChange={(e) => setDraftName(e.target.value)}
              />

              <fieldset className="mt-8">
                <legend className="text-[1.1rem] font-bold">{t("create.animals.speciesLabel")}</legend>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {SPECIES.map((sp) => (
                    <button key={sp} type="button" className="chip !min-h-14 justify-center text-[1.05rem]" aria-pressed={draftSpecies === sp} onClick={() => setDraftSpecies(sp)}>
                      {t(`species.${sp}`)}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>
          </form>
        </FlowShell>
      );
    }

    // ── Écran « ses photos » ──
    const tips = { good: list<string[]>("create.tips.good"), bad: list<string[]>("create.tips.bad") };
    const shownName = draftName.trim() || animal.name.trim();
    const label = shownName || t("create.animals.unnamed");
    const sending = uploading[index] ?? 0;
    const full = animal.photos.length >= LIMITS.maxPhotosPerAnimal;
    const hasPhotos = animal.photos.length > 0;
    const continueStep1 = () => {
      const next = animals.findIndex((x) => x.photos.length === 0);
      if (next >= 0) open(next, "photos");
      else goStep(2);
    };
    const addAnimal = async () => {
      const position = animals.length;
      if (await act((base) => api(`${base}/animals`, { method: "POST", body: { species: "cat" } }))) {
        setCurrent(position);
        setDraftName("");
        setDraftSpecies("cat");
        setSub("who");
        window.scrollTo({ top: 0 });
      }
    };
    const removeCurrent = async () => {
      const id = animal.id;
      const rest = animals.filter((x) => x.id !== id);
      if (await act((base) => api(`${base}/animals/${id}`, { method: "DELETE" }))) open(Math.max(0, index - 1), "photos", rest);
    };
    return (
      <FlowShell
        step={1}
        footer={
          <>
            <BackButton label={t("common.back")} onClick={() => open(index, "who")} />
            <button type="button" className="btn btn-primary flex-1 sm:flex-none" disabled={!hasPhotos || busyUploading} onClick={continueStep1}>
              {busyUploading ? t("create.animals.uploading") : t("common.continue")} <Icon name="arrow" />
            </button>
          </>
        }
      >
        <div
          className="container-page pt-8 md:pt-14"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            addFiles(animal.id, index, e.dataTransfer.files);
          }}
        >
          <div className="mx-auto max-w-xl">
            {animals.length > 1 && (
              <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label={t("create.animals.troupe")}>
                {animals.map((x, i) => (
                  <button key={x.id} type="button" className="chip !pl-1.5" aria-pressed={i === index} onClick={() => i !== index && open(i, "photos")}>
                    {x.photos[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={x.photos[0].url} alt="" className="h-8 w-8 rounded-full object-cover" />
                    ) : (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-cream-deep text-ink">
                        <Icon name="paw" size={16} />
                      </span>
                    )}
                    {(i === index ? shownName : x.name.trim()) || t("create.animals.cardTitle", { n: i + 1 })}
                  </button>
                ))}
              </div>
            )}

            <h1 className="text-[2.1rem] font-semibold md:text-[2.8rem]">
              {shownName ? t("create.animals.photosTitle", { name: shownName }) : t("create.animals.photosTitleFallback")}
            </h1>
            <p className="mt-3 text-[1.1rem] text-ink-soft">{t("create.animals.photosLead")}</p>

            <PhotoTips good={tips.good} bad={tips.bad} />

            <div className="mt-6">{errorBox}</div>

            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              data-testid={`animal-${index}-file`}
              onChange={(e) => {
                if (e.target.files) addFiles(animal.id, index, e.target.files);
                e.target.value = "";
              }}
            />

            {!hasPhotos && sending === 0 ? (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-[1.5rem] border-2 border-dashed border-apricot-deep bg-apricot-soft/40 px-5 py-9 text-center transition-colors hover:bg-apricot-soft/70"
              >
                <Icon name="camera" size={34} className="text-apricot-deep" />
                <span className="text-[1.2rem] font-bold">{t("create.animals.browse")}</span>
                <span className="hidden text-ink-soft md:inline">{t("create.animals.dropHint")}</span>
              </button>
            ) : (
              <>
                <ul className="grid grid-cols-3 gap-3">
                  {animal.photos.map((photo, i) => (
                    <li key={photo.id} className="relative aspect-square overflow-hidden rounded-2xl bg-cream-deep">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.url} alt={t("create.animals.photoAlt", { n: i + 1, name: label })} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => act((base) => api(`${base}/photos/${photo.id}`, { method: "DELETE" }))}
                        aria-label={`${t("create.animals.removePhoto")} (${i + 1})`}
                        className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center"
                      >
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-night/80 text-cream">
                          <Icon name="x" size={16} />
                        </span>
                      </button>
                    </li>
                  ))}
                  {Array.from({ length: sending }, (_, i) => (
                    <li key={`up-${i}`} className="flex aspect-square animate-pulse items-center justify-center rounded-2xl bg-cream-deep text-ink-soft" role="status" aria-label={t("create.animals.uploading")}>
                      <Icon name="camera" size={26} />
                    </li>
                  ))}
                  {!full && (
                    <li>
                      <button
                        type="button"
                        onClick={() => fileInput.current?.click()}
                        className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-ink/30 font-bold transition-colors hover:border-ink hover:bg-paper"
                      >
                        <Icon name="plus" /> {t("create.animals.more")}
                      </button>
                    </li>
                  )}
                </ul>
                <p className="mt-3 text-[0.95rem] text-ink-soft" aria-live="polite">
                  {animal.photos.length === 1 && sending === 0
                    ? t("create.animals.countOne")
                    : t("create.animals.count", { n: animal.photos.length, max: LIMITS.maxPhotosPerAnimal })}
                </p>
              </>
            )}

            <p className="mt-6 flex items-start gap-2 text-[0.95rem] text-ink-soft">
              <Icon name="lock" size={18} className="mt-0.5 flex-none" /> {t("create.animals.privacy")}
            </p>

            {(animals.length < LIMITS.maxAnimals || animals.length > 1) && (
              <div className="mt-8 flex flex-col items-start gap-1 border-t border-ink/10 pt-5">
                {animals.length < LIMITS.maxAnimals && hasPhotos && (
                  <>
                    <button type="button" onClick={addAnimal} disabled={busyUploading} className="inline-flex min-h-12 items-center gap-2 text-left text-[1.05rem] font-bold">
                      <Icon name="plus" size={20} className="flex-none" /> <span className="underline underline-offset-4">{t("create.animals.addAnimal")}</span>
                    </button>
                    <p className="-mt-1 mb-2 pl-7 text-[0.92rem] text-ink-soft">{t("create.animals.addAnimalHint")}</p>
                  </>
                )}
                {animals.length > 1 && (
                  <button type="button" onClick={removeCurrent} disabled={busyUploading} className="inline-flex min-h-11 items-center gap-2 text-[0.95rem] font-semibold text-ink-soft hover:text-danger">
                    <Icon name="trash" size={18} /> {t("create.animals.removeAnimal")}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </FlowShell>
    );
  }

  // ───────────────────────── Étape 2 : l'aventure ─────────────────────────
  return (
    <FlowShell
      step={2}
      footer={
        <>
          <BackButton label={t("common.back")} onClick={() => goStep(1)} />
          <div className="flex min-w-0 flex-1 items-center justify-end gap-4">
            <p className="hidden min-w-0 truncate text-right text-[0.95rem] md:block">
              {chosen ? (
                <>
                  <span className="text-ink-soft">{t("create.adventure.barChosen")}</span> <strong>{chosen.title}</strong>
                  <span className="block text-sm text-ink-soft">{t("create.adventure.freeNote")}</span>
                </>
              ) : (
                <span className="text-ink-soft">{t("create.adventure.barEmpty")}</span>
              )}
            </p>
            <button type="button" className="btn btn-primary min-w-0 flex-1 sm:flex-none" disabled={!chosen || !promptOk || submitting} onClick={submit}>
              {submitting ? t("create.adventure.submitting") : t("create.adventure.submit")} <Icon name="arrow" />
            </button>
          </div>
        </>
      }
    >
      <div className="container-page pt-8 md:pt-12">
        <h1 className="text-[2.1rem] font-semibold md:text-[2.8rem]">
          {namesText ? t("create.adventure.title", { names: namesText }) : t("create.adventure.titleFallback")}
        </h1>
        <p className="mt-3 text-[1.1rem] text-ink-soft">{t("create.adventure.lead")}</p>

        <div className="scroll-row -mx-5 mt-4 px-5 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label={t("home.catalog.filters")}>
          <button type="button" className="chip" aria-pressed={category === "all"} onClick={() => setCategory("all")}>
            {t("create.adventure.all")}
          </button>
          {(catalog?.categories ?? [])
            .filter((c) => compatible.some((tpl) => tpl.category === c.id))
            .map((c) => (
              <button key={c.id} type="button" className="chip" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
                {c.label}
              </button>
            ))}
        </div>

        {errorBox}

        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5" role="radiogroup" aria-label={t("create.adventure.lead")}>
          {visible.map((tpl) => (
            <li key={tpl.id}>
              <AdventureCard tpl={tpl} selected={tpl.id === selected} onSelect={() => setSelected(tpl.id)} />
            </li>
          ))}
        </ul>

        {hiddenCount > 0 && <p className="mt-6 text-[0.95rem] text-ink-soft">{t("create.adventure.hidden", { n: hiddenCount })}</p>}

        {chosen?.custom && (
          <div className="card mx-auto mt-8 max-w-2xl p-6 md:p-8">
            <h2 className="text-[1.5rem] font-semibold">{t("create.adventure.customTitle")}</h2>
            <label htmlFor="custom-prompt" className="mt-4 block font-bold">
              {t("create.adventure.customLabel")}
            </label>
            <p id="custom-hint" className="text-[0.95rem] text-ink-soft">{t("create.adventure.customHint")}</p>
            <textarea
              id="custom-prompt"
              aria-describedby="custom-hint"
              className="field mt-3 min-h-36 resize-y"
              maxLength={LIMITS.maxCustomPromptLength}
              placeholder={t("create.adventure.customPlaceholder")}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <p className="mt-1 text-right text-sm text-ink-soft">{t("create.adventure.customCount", { n: prompt.length, max: LIMITS.maxCustomPromptLength })}</p>
          </div>
        )}
      </div>
    </FlowShell>
  );
}

/** Lien « Retour » explicite, présent sur chaque écran du parcours après le premier. */
function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="btn btn-ghost !px-4" onClick={onClick}>
      <Icon name="back" /> {label}
    </button>
  );
}

function AdventureCard({ tpl, selected, onSelect }: { tpl: TemplateView; selected: boolean; onSelect: () => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  // Sur ordinateur, l'aperçu vidéo se lance au survol ; sur téléphone, à la sélection.
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (selected) el.play().catch(() => {});
    else el.pause();
  }, [selected]);
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      onMouseEnter={() => video.current?.play().catch(() => {})}
      onMouseLeave={() => !selected && video.current?.pause()}
      className="group block w-full rounded-[1.4rem] text-left"
    >
      <span className={`poster block !rounded-[1.25rem] transition-all duration-200 ${selected ? "ring-[5px] ring-apricot ring-offset-4 ring-offset-cream" : "group-hover:-translate-y-1"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {tpl.posterUrl && <img src={tpl.posterUrl} alt="" loading="lazy" />}
        {tpl.videoUrl && <video ref={video} src={tpl.videoUrl} muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} />}
        {selected && (
          <span className="absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-apricot text-ink shadow-lg">
            <Icon name="check" />
          </span>
        )}
        <span className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap gap-1.5 p-3">
          {tpl.custom && <span className="rounded-full bg-paper px-2.5 py-0.5 text-xs font-bold text-ink">{t("home.catalog.customBadge")}</span>}
          {tpl.idealForGroups && <span className="rounded-full bg-apricot px-2.5 py-0.5 text-xs font-bold text-ink">{t("home.catalog.groups")}</span>}
        </span>
      </span>
      <span className="mt-3 block font-display text-[1.15rem] font-semibold leading-tight">{tpl.title}</span>
      <span className="mt-1 block text-[0.92rem] leading-snug text-ink-soft">{tpl.tagline}</span>
      <span className="sr-only">{selected ? t("create.adventure.selected") : t("create.adventure.select")}</span>
    </button>
  );
}

/** Silhouette de chat dessinée maison pour les vignettes de conseils (aucune image externe). */
function CatShape({ fill }: { fill: string }) {
  return (
    <g fill={fill}>
      <ellipse cx="48" cy="66" rx="17" ry="20" />
      <circle cx="48" cy="38" r="15" />
      <path d="M35 32l-2-17 13 9zM61 32l2-17-13 9z" />
      <path d="M63 78c12 2 17-6 13-15" fill="none" stroke={fill} strokeWidth="6" strokeLinecap="round" />
    </g>
  );
}

/** Trois vignettes : deux bons exemples, un à éviter. Les légendes disent tout, le dessin aide à comprendre. */
function PhotoTips({ good, bad }: { good: string[]; bad: string[] }) {
  const { t } = useI18n();
  const items = [
    { text: good[0], ok: true, art: (
      <>
        <rect width="96" height="96" fill="#d9ebf7" />
        <circle cx="78" cy="18" r="9" fill="#fbdcc4" />
        <g transform="translate(-24 -22) scale(1.5)"><CatShape fill="#e8944a" /></g>
        <circle cx="40" cy="34" r="2.6" fill="#2a1b33" /><circle cx="56" cy="34" r="2.6" fill="#2a1b33" />
      </>
    ) },
    { text: good[1], ok: true, art: (
      <>
        <rect width="96" height="96" fill="#d9ebf7" />
        <rect y="70" width="96" height="26" fill="#f3e5cd" />
        <g transform="translate(9 12) scale(0.8)"><CatShape fill="#e8944a" /></g>
      </>
    ) },
    { text: bad[0], ok: false, art: (
      <>
        <defs><filter id="tip-blur"><feGaussianBlur stdDeviation="3.2" /></filter></defs>
        <rect width="96" height="96" fill="#33223f" />
        <g filter="url(#tip-blur)" transform="translate(4 4) scale(0.92)"><CatShape fill="#6f5c7a" /></g>
      </>
    ) },
  ];
  return (
    <section aria-label={t("create.tips.title")} className="mt-6">
      <ul className="grid grid-cols-3 gap-3">
        {items.map((item) => (
          <li key={item.text}>
            <div className="relative overflow-hidden rounded-2xl">
              <svg viewBox="0 0 96 96" className="block w-full" aria-hidden="true">{item.art}</svg>
              <span className={`absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-white ${item.ok ? "bg-success" : "bg-danger"}`}>
                <Icon name={item.ok ? "check" : "x"} size={16} />
              </span>
            </div>
            <p className="mt-2 text-[0.92rem] font-semibold leading-snug">
              <span className="sr-only">{t(item.ok ? "create.tips.goodLabel" : "create.tips.badLabel")} : </span>
              {item.text}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[0.95rem] text-ink-soft">{t("create.tips.ideal")}</p>
    </section>
  );
}
