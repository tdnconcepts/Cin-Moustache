import "server-only";
import { db, newId, nowIso } from "./db";
import { AppError } from "./errors";
import { getCategories } from "./settings";
import { SPECIES, type CatalogView, type Species, type TemplateText, type TemplateView } from "@/lib/types";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { isDrawnClip, isIllustration } from "@/lib/catalog";

/** Ligne brute de la table templates. */
export interface TemplateRow {
  id: string;
  slug: string;
  category: string;
  status: "draft" | "published";
  sort: number;
  featured: number;
  is_custom: number;
  ideal_for_groups: number;
  translations: string;
  poster_url: string | null;
  video_url: string | null;
  species: string;
  min_animals: number;
  max_animals: number;
  production: string;
  created_at: string;
  updated_at: string;
}

function text(row: TemplateRow, locale: string): TemplateText {
  const tr = JSON.parse(row.translations) as Record<string, TemplateText>;
  return tr[locale] ?? tr[DEFAULT_LOCALE] ?? Object.values(tr)[0] ?? { title: row.slug, tagline: "", description: "" };
}

export function toTemplateView(row: TemplateRow, locale: string): TemplateView {
  return {
    id: row.id,
    slug: row.slug,
    category: row.category,
    featured: row.featured === 1,
    custom: row.is_custom === 1,
    idealForGroups: row.ideal_for_groups === 1,
    ...text(row, locale),
    posterUrl: row.poster_url,
    // Pas de clip dessiné sous une affiche photoréaliste : le clip revient dès qu'un vrai extrait est envoyé.
    videoUrl: isIllustration(row.poster_url) && isDrawnClip(row.video_url) ? null : row.video_url,
    species: JSON.parse(row.species) as Species[],
    minAnimals: row.min_animals,
    maxAnimals: row.max_animals,
  };
}

export function getTemplateRow(id: string): TemplateRow | undefined {
  return db().prepare("SELECT * FROM templates WHERE id = ?").get(id) as TemplateRow | undefined;
}

export function listTemplateRows(): TemplateRow[] {
  return db().prepare("SELECT * FROM templates ORDER BY sort, created_at").all() as unknown as TemplateRow[];
}

/** Catalogue public : uniquement les aventures publiées. */
export function getCatalog(locale: string): CatalogView {
  const rows = listTemplateRows().filter((r) => r.status === "published");
  const used = new Set(rows.map((r) => r.category));
  return {
    categories: getCategories()
      .filter((c) => used.has(c.id))
      .map((c) => ({ id: c.id, label: c.labels[locale] ?? c.labels[DEFAULT_LOCALE] ?? c.id })),
    templates: rows.map((r) => toTemplateView(r, locale)),
  };
}

export { isCompatible } from "@/lib/catalog";

// ---------- administration ----------

export interface TemplateInput {
  slug: string;
  category: string;
  status: "draft" | "published";
  sort: number;
  featured: boolean;
  custom: boolean;
  idealForGroups: boolean;
  translations: Record<string, TemplateText>;
  posterUrl: string | null;
  videoUrl: string | null;
  species: Species[];
  minAnimals: number;
  maxAnimals: number;
  production: Record<string, unknown>;
}

export function toAdminTemplate(row: TemplateRow): TemplateInput & { id: string; updatedAt: string } {
  return {
    id: row.id,
    slug: row.slug,
    category: row.category,
    status: row.status,
    sort: row.sort,
    featured: row.featured === 1,
    custom: row.is_custom === 1,
    idealForGroups: row.ideal_for_groups === 1,
    translations: JSON.parse(row.translations),
    posterUrl: row.poster_url,
    videoUrl: row.video_url,
    species: JSON.parse(row.species),
    minAnimals: row.min_animals,
    maxAnimals: row.max_animals,
    production: JSON.parse(row.production),
    updatedAt: row.updated_at,
  };
}

function validate(raw: Partial<TemplateInput>): TemplateInput {
  const slug = String(raw.slug ?? "").trim().toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 60) throw new AppError("template_slug_invalid");
  const fr = raw.translations?.[DEFAULT_LOCALE];
  if (!fr || !String(fr.title ?? "").trim()) throw new AppError("template_title_required");
  const translations: Record<string, TemplateText> = {};
  for (const [locale, t] of Object.entries(raw.translations ?? {})) {
    translations[locale] = {
      title: String(t.title ?? "").trim().slice(0, 80),
      tagline: String(t.tagline ?? "").trim().slice(0, 160),
      description: String(t.description ?? "").trim().slice(0, 600),
    };
  }
  const species = (raw.species ?? []).filter((s): s is Species => (SPECIES as readonly string[]).includes(s));
  if (species.length === 0) throw new AppError("template_species_required");
  const min = Math.min(3, Math.max(1, Math.round(Number(raw.minAnimals ?? 1))));
  const max = Math.min(3, Math.max(min, Math.round(Number(raw.maxAnimals ?? 3))));
  const url = (v: unknown) => {
    const s = typeof v === "string" ? v.trim() : "";
    if (!s) return null;
    // Uniquement des chemins locaux du site : pas d'URL externe arbitraire.
    if (!/^\/(media|api\/media)\/[\w\-./]+$/.test(s) || s.includes("..")) throw new AppError("template_media_invalid");
    return s;
  };
  return {
    slug,
    category: String(raw.category ?? "").trim() || "epopees",
    status: raw.status === "published" ? "published" : "draft",
    sort: Math.round(Number(raw.sort ?? 0)) || 0,
    featured: Boolean(raw.featured),
    custom: Boolean(raw.custom),
    idealForGroups: Boolean(raw.idealForGroups),
    translations,
    posterUrl: url(raw.posterUrl),
    videoUrl: url(raw.videoUrl),
    species,
    minAnimals: min,
    maxAnimals: max,
    production: raw.production && typeof raw.production === "object" ? raw.production : {},
  };
}

export function saveTemplate(id: string | null, raw: Partial<TemplateInput>): TemplateRow {
  const t = validate(raw);
  const clash = db().prepare("SELECT id FROM templates WHERE slug = ?").get(t.slug) as { id: string } | undefined;
  if (clash && clash.id !== id) throw new AppError("template_slug_taken", 409);
  const now = nowIso();
  const values = [
    t.slug, t.category, t.status, t.sort, t.featured ? 1 : 0, t.custom ? 1 : 0, t.idealForGroups ? 1 : 0,
    JSON.stringify(t.translations), t.posterUrl, t.videoUrl, JSON.stringify(t.species),
    t.minAnimals, t.maxAnimals, JSON.stringify(t.production),
  ];
  if (id) {
    if (!getTemplateRow(id)) throw new AppError("not_found", 404);
    db()
      .prepare(
        `UPDATE templates SET slug=?, category=?, status=?, sort=?, featured=?, is_custom=?, ideal_for_groups=?,
         translations=?, poster_url=?, video_url=?, species=?, min_animals=?, max_animals=?, production=?, updated_at=? WHERE id=?`
      )
      .run(...values, now, id);
    return getTemplateRow(id)!;
  }
  const newTemplateId = newId();
  db()
    .prepare(
      `INSERT INTO templates (slug, category, status, sort, featured, is_custom, ideal_for_groups, translations,
        poster_url, video_url, species, min_animals, max_animals, production, id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(...values, newTemplateId, now, now);
  return getTemplateRow(newTemplateId)!;
}

export function deleteTemplate(id: string) {
  const used = db().prepare("SELECT COUNT(*) AS n FROM orders WHERE template_id = ?").get(id) as { n: number };
  // Une aventure déjà commandée n'est jamais supprimée : on la dépublie pour garder l'historique.
  if (used.n > 0) throw new AppError("template_in_use", 409);
  db().prepare("DELETE FROM templates WHERE id = ?").run(id);
}
