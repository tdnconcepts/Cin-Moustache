/**
 * Recette de production d'une aventure — structure libre : une suite ordonnée de segments, chacun
 * « généré » (plans IA) ou « montage » (intro, carton, écran de fin…), de durée quelconque.
 * Partagée par le laboratoire, le studio, la production et les finances (code navigateur + serveur).
 */
import type { Species } from "./types";

export type RecipeStatus = "draft" | "review" | "validated" | "archived";
export const RECIPE_STATUS_LABEL: Record<RecipeStatus, string> = {
  draft: "Brouillon",
  review: "En relecture",
  validated: "Validée",
  archived: "Archivée",
};

/** Méthodes étudiées au laboratoire (docs/LAB.md). */
export type Method = "A" | "B" | "C" | "other";
export const METHOD_LABEL: Record<Method, string> = {
  A: "Image personnalisée → animation",
  B: "Vidéo de référence → remplacement / mouvement",
  C: "Plans courts assemblés",
  other: "Autre",
};

export interface GeneratedSegment {
  id: string;
  kind: "generated";
  name: string;
  seconds: number;
  method: Method;
  /** Étape image (méthodes A/C) : prompt, modèle, références supplémentaires (chemins d'images). */
  image: { prompt: string; model: string; references: string[] } | null;
  /** Étape vidéo : prompt de mouvement, modèle, résolution, vidéo de référence (méthode B). */
  video: { prompt: string; model: string; resolution: string; motionReference: string | null };
  notes?: string;
}

export interface EditSegment {
  id: string;
  kind: "edit";
  name: string;
  seconds: number;
  /** Gabarit de montage : photo de l'animal en intro, carton de titre, écran de fin, ou libre. */
  template: "intro-photo" | "title-card" | "end-card" | "custom";
  text: string;
  notes?: string;
}

export type Segment = GeneratedSegment | EditSegment;

export interface SfxCue {
  /** id de segment, « start » ou « end » */
  at: string;
  offset: number;
  type: "whoosh" | "thud" | "pop" | "ding" | "shutter";
}

export interface Recipe {
  schema: 1;
  aspectRatio: string;
  resolution: string;
  style: string;
  /** Clause d'identité ; {animal}, {species} et {name} sont remplacés. */
  identity: string;
  wardrobe: string;
  negative: string;
  segments: Segment[];
  audio: {
    music: { file: string | null; start: number; mood: string; license: string };
    sfx: SfxCue[];
  };
  edit: { transitions: "cut" | "fade"; watermark: boolean; instructions: string };
  species: Species[];
  animals: { min: number; max: number };
  /** Hypothèses propres à la recette pour l'estimation des coûts (sinon valeurs globales). */
  attempts?: { image: number; video: number };
}

export const newSegmentId = () => `s${Math.random().toString(36).slice(2, 8)}`;

export function emptyRecipe(): Recipe {
  return {
    schema: 1,
    aspectRatio: "9:16",
    resolution: "1080p",
    style: "Photorealistic cinematic look, natural fur detail, shallow depth of field",
    identity:
      "The {species} is exactly the animal from the reference photo: {animal}. Keep its exact coat colours, markings, eye colour, ear shape and proportions. It stays a real animal.",
    wardrobe: "",
    negative: "extra limbs, extra tails, deformed paws, human hands, text, watermark, logo, cartoon",
    segments: [
      { id: "intro", kind: "edit", name: "Intro", seconds: 2, template: "intro-photo", text: "Avec {name}" },
      {
        id: "s1", kind: "generated", name: "Plan 1", seconds: 5, method: "A",
        image: { prompt: "", model: "nano-banana-2.1", references: [] },
        video: { prompt: "", model: "kling-2.5", resolution: "1080p", motionReference: null },
      },
      { id: "end", kind: "edit", name: "Fin", seconds: 3, template: "end-card", text: "{name}" },
    ],
    audio: { music: { file: null, start: 0, mood: "", license: "" }, sfx: [] },
    edit: { transitions: "cut", watermark: false, instructions: "" },
    species: ["cat", "dog", "rabbit", "other"],
    animals: { min: 1, max: 3 },
  };
}

export const totalSeconds = (r: Recipe) => r.segments.reduce((s, x) => s + (Number(x.seconds) || 0), 0);
export const generatedSeconds = (r: Recipe) =>
  r.segments.filter((x) => x.kind === "generated").reduce((s, x) => s + (Number(x.seconds) || 0), 0);

/** Remplace {animal}, {species}, {name} dans un texte de recette. */
export function fillPrompt(text: string, ref: { species?: string; description?: string; name?: string }) {
  const species = ref.species === "dog" ? "dog" : ref.species === "cat" ? "cat" : ref.species === "rabbit" ? "rabbit" : "pet";
  return text
    .replaceAll("{species}", species)
    .replaceAll("{animal}", ref.description || `the ${species} from the photos`)
    .replaceAll("{name}", ref.name || "");
}

/** Prompt complet d'une étape d'un plan, tel qu'il faut le coller dans l'outil de génération. */
export function composePrompt(r: Recipe, seg: GeneratedSegment, step: "image" | "video" | "motion", ref: { species?: string; description?: string; name?: string }) {
  if (step === "image") return fillPrompt(`${seg.image?.prompt ?? ""} ${r.identity} Wardrobe: ${r.wardrobe}. ${r.style}.`, ref).trim();
  if (step === "motion") return fillPrompt(`${seg.video.prompt} ${r.identity} Wardrobe: ${r.wardrobe}.`, ref).trim();
  return fillPrompt(`${seg.video.prompt} ${r.style}.`, ref).trim();
}

type LooseSegment = {
  id?: unknown; kind?: unknown; name?: unknown; seconds?: unknown; template?: unknown; text?: unknown; notes?: unknown; method?: unknown;
  image?: { prompt?: unknown; model?: unknown; references?: unknown[] } | null;
  video?: { prompt?: unknown; model?: unknown; resolution?: unknown; motionReference?: unknown };
};

/** Valide et normalise une recette reçue (API) : jamais de confiance aveugle dans le JSON envoyé. */
export function normalizeRecipe(input: unknown): Recipe {
  const base = emptyRecipe();
  const r = (input ?? {}) as Partial<Recipe>;
  const str = (v: unknown, max = 4000) => String(v ?? "").slice(0, max);
  const num = (v: unknown, min: number, max: number, d: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const segments: Segment[] = (Array.isArray(r.segments) ? r.segments : base.segments).slice(0, 40).map((s, i) => {
    const raw = s as unknown as LooseSegment;
    const id = str(raw.id, 40).replace(/[^a-zA-Z0-9_-]/g, "") || `s${i + 1}`;
    if (raw.kind === "edit") {
      const tpl = ["intro-photo", "title-card", "end-card", "custom"].includes(String(raw.template)) ? (raw.template as EditSegment["template"]) : "custom";
      return { id, kind: "edit", name: str(raw.name, 80) || `Montage ${i + 1}`, seconds: num(raw.seconds, 0.5, 60, 2), template: tpl, text: str(raw.text, 200), notes: str(raw.notes, 2000) };
    }
    const method = (["A", "B", "C", "other"].includes(String(raw.method)) ? raw.method : "A") as Method;
    return {
      id, kind: "generated", name: str(raw.name, 80) || `Plan ${i + 1}`, seconds: num(raw.seconds, 1, 60, 5), method,
      image: raw.image === null ? null : {
        prompt: str(raw.image?.prompt), model: str(raw.image?.model, 80) || "nano-banana-2.1",
        references: Array.isArray(raw.image?.references) ? raw.image.references.map((x) => str(x, 300)).slice(0, 10) : [],
      },
      video: {
        prompt: str(raw.video?.prompt), model: str(raw.video?.model, 80) || "kling-2.5",
        resolution: str(raw.video?.resolution, 10) || "1080p", motionReference: raw.video?.motionReference ? str(raw.video.motionReference, 300) : null,
      },
      notes: str(raw.notes, 2000),
    };
  });
  const sfxTypes = ["whoosh", "thud", "pop", "ding", "shutter"];
  return {
    schema: 1,
    aspectRatio: str(r.aspectRatio, 10) || base.aspectRatio,
    resolution: str(r.resolution, 10) || base.resolution,
    style: str(r.style ?? base.style),
    identity: str(r.identity ?? base.identity),
    wardrobe: str(r.wardrobe),
    negative: str(r.negative ?? base.negative),
    segments,
    audio: {
      music: {
        file: r.audio?.music?.file ? str(r.audio.music.file, 300) : null,
        start: num(r.audio?.music?.start, 0, 3600, 0),
        mood: str(r.audio?.music?.mood, 80),
        license: str(r.audio?.music?.license, 500),
      },
      sfx: (Array.isArray(r.audio?.sfx) ? r.audio!.sfx : [])
        .filter((c) => sfxTypes.includes(String(c?.type)))
        .slice(0, 60)
        .map((c) => ({ at: str(c.at, 40), offset: num(c.offset, 0, 60, 0), type: c.type })),
    },
    edit: {
      transitions: r.edit?.transitions === "fade" ? "fade" : "cut",
      watermark: Boolean(r.edit?.watermark),
      instructions: str(r.edit?.instructions),
    },
    species: (Array.isArray(r.species) && r.species.length ? r.species : base.species).filter((s): s is Species =>
      ["cat", "dog", "rabbit", "other"].includes(String(s))
    ),
    animals: { min: num(r.animals?.min, 1, 3, 1), max: num(r.animals?.max, 1, 3, 3) },
    attempts: r.attempts ? { image: num(r.attempts.image, 1, 10, 1.5), video: num(r.attempts.video, 1, 10, 1.4) } : undefined,
  };
}
