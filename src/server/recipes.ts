import "server-only";
import { normalizeRecipe, totalSeconds, type Recipe, type RecipeStatus } from "@/lib/recipe";
import { audit, type Actor } from "./auth";
import { db, newId, nowIso, tx } from "./db";
import { AppError } from "./errors";

/**
 * Recettes de production : une recette appartient (ou non) à une aventure, a un statut de validation et un
 * historique de versions. Le laboratoire les teste, le studio les édite, et une recette validée peut être
 * « mise en production » : elle est alors copiée dans la configuration de production de l'aventure.
 *
 * Validation à deux : une recette passe « En relecture » à la demande de son auteur, puis l'autre personne la
 * valide. Le propriétaire peut valider seul (la validation est alors marquée « sans relecture » dans le journal).
 */
export interface RecipeRow {
  id: string; template_id: string | null; name: string; status: RecipeStatus; version: number; data: string;
  created_by: string | null; updated_by: string | null; review_requested_by: string | null; validated_by: string | null;
  validated_at: string | null; promoted_at: string | null; created_at: string; updated_at: string;
}

const userName = (id: string | null) => (id ? ((db().prepare("SELECT name FROM users WHERE id = ?").get(id) as { name: string } | undefined)?.name ?? "—") : "Installation");

export function toRecipeView(row: RecipeRow) {
  const data = normalizeRecipe(JSON.parse(row.data));
  const template = row.template_id
    ? (db().prepare("SELECT id, slug, json_extract(translations, '$.fr.title') AS title, poster_url AS posterUrl FROM templates WHERE id = ?").get(row.template_id) as { id: string; slug: string; title: string; posterUrl: string | null } | undefined) ?? null
    : null;
  return {
    id: row.id, name: row.name, status: row.status, version: row.version, data, template,
    totalSeconds: totalSeconds(data),
    createdBy: userName(row.created_by), updatedBy: userName(row.updated_by), updatedById: row.updated_by,
    reviewRequestedBy: row.review_requested_by ? userName(row.review_requested_by) : null, reviewRequestedById: row.review_requested_by,
    validatedBy: row.validated_by ? userName(row.validated_by) : null, validatedAt: row.validated_at, promotedAt: row.promoted_at,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
export type RecipeView = ReturnType<typeof toRecipeView>;

export const getRecipeRow = (id: string) => db().prepare("SELECT * FROM recipes WHERE id = ?").get(id) as RecipeRow | undefined;

export function listRecipes(filter: { templateId?: string; status?: string } = {}) {
  const where: string[] = [], args: string[] = [];
  if (filter.templateId) { where.push("template_id = ?"); args.push(filter.templateId); }
  if (filter.status) { where.push("status = ?"); args.push(filter.status); }
  return (db().prepare(`SELECT * FROM recipes ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY updated_at DESC`).all(...args) as unknown as RecipeRow[]).map(toRecipeView);
}

function snapshot(row: RecipeRow, actor: Actor | null, note: string | null) {
  db().prepare("INSERT INTO recipe_versions (id, recipe_id, version, data, status, created_by, created_at, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(newId(), row.id, row.version, row.data, row.status, actor?.id ?? null, nowIso(), note);
}

export function createRecipe(actor: Actor | null, input: { name: string; templateId?: string | null; data?: unknown; status?: RecipeStatus }) {
  const name = String(input.name ?? "").trim().slice(0, 120);
  if (!name) throw new AppError("recipe_name_required");
  const data = normalizeRecipe(input.data);
  const id = newId(), now = nowIso();
  db().prepare(
    `INSERT INTO recipes (id, template_id, name, status, version, data, created_by, updated_by, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`
  ).run(id, input.templateId ?? null, name, input.status ?? "draft", JSON.stringify(data), actor?.id ?? null, actor?.id ?? null, now, now);
  const row = getRecipeRow(id)!;
  snapshot(row, actor, "Création");
  if (actor) audit(actor, "recipe.create", `Recette créée : ${name}`, "recipe", id);
  return toRecipeView(row);
}

/**
 * Enregistre une nouvelle version. `baseVersion` protège contre les modifications simultanées : si la recette a
 * changé depuis que l'interface l'a chargée, l'enregistrement est refusé (recipe_conflict).
 * Toute modification d'une recette validée la repasse en brouillon.
 */
export function updateRecipe(actor: Actor, id: string, input: { baseVersion: number; name?: string; data?: unknown; templateId?: string | null; note?: string }) {
  return tx(() => {
    const row = getRecipeRow(id);
    if (!row) throw new AppError("not_found", 404);
    if (Number(input.baseVersion) !== row.version) throw new AppError("recipe_conflict", 409);
    const data = input.data === undefined ? row.data : JSON.stringify(normalizeRecipe(input.data));
    const name = input.name === undefined ? row.name : String(input.name).trim().slice(0, 120) || row.name;
    const templateId = input.templateId === undefined ? row.template_id : input.templateId;
    const status: RecipeStatus = row.status === "validated" || row.status === "review" ? "draft" : row.status;
    db().prepare(
      `UPDATE recipes SET name = ?, data = ?, template_id = ?, status = ?, version = version + 1, updated_by = ?, updated_at = ?,
        validated_by = CASE WHEN ? = 'draft' THEN NULL ELSE validated_by END, validated_at = CASE WHEN ? = 'draft' THEN NULL ELSE validated_at END,
        review_requested_by = CASE WHEN ? = 'draft' THEN NULL ELSE review_requested_by END
       WHERE id = ?`
    ).run(name, data, templateId, status, actor.id, nowIso(), status, status, status, id);
    const fresh = getRecipeRow(id)!;
    snapshot(fresh, actor, input.note ?? null);
    audit(actor, "recipe.update", `Recette modifiée : ${name} (v${fresh.version})${row.status !== status ? " — repassée en brouillon" : ""}`, "recipe", id);
    return toRecipeView(fresh);
  });
}

export function setRecipeStatus(actor: Actor, id: string, action: "request_review" | "validate" | "reject" | "archive" | "reopen") {
  const row = getRecipeRow(id);
  if (!row) throw new AppError("not_found", 404);
  const now = nowIso();
  const set = (status: RecipeStatus, extra = "", args: (string | null)[] = []) =>
    db().prepare(`UPDATE recipes SET status = ?, updated_at = ? ${extra} WHERE id = ?`).run(status, now, ...args, id);
  if (action === "request_review") {
    if (row.status !== "draft") throw new AppError("recipe_bad_status");
    set("review", ", review_requested_by = ?", [actor.id]);
    audit(actor, "recipe.review", `Relecture demandée : ${row.name} (v${row.version})`, "recipe", id);
  } else if (action === "validate") {
    if (row.status !== "review" && !(row.status === "draft" && actor.role === "owner")) throw new AppError("recipe_bad_status");
    const self = row.review_requested_by === actor.id || (row.status === "draft") || row.updated_by === actor.id;
    if (self && actor.role !== "owner") throw new AppError("recipe_needs_other_reviewer", 403);
    set("validated", ", validated_by = ?, validated_at = ?", [actor.id, now]);
    audit(actor, "recipe.validate", `Recette validée : ${row.name} (v${row.version})${self ? " — sans relecture par une autre personne" : ""}`, "recipe", id);
  } else if (action === "reject") {
    if (row.status !== "review") throw new AppError("recipe_bad_status");
    set("draft", ", review_requested_by = NULL");
    audit(actor, "recipe.reject", `Recette renvoyée en brouillon : ${row.name}`, "recipe", id);
  } else if (action === "archive") {
    set("archived");
    audit(actor, "recipe.archive", `Recette archivée : ${row.name}`, "recipe", id);
  } else {
    set("draft");
    audit(actor, "recipe.reopen", `Recette rouverte : ${row.name}`, "recipe", id);
  }
  return toRecipeView(getRecipeRow(id)!);
}

export function recipeVersions(id: string) {
  return (db().prepare("SELECT id, version, status, created_by AS createdBy, created_at AS createdAt, note FROM recipe_versions WHERE recipe_id = ? ORDER BY version DESC").all(id) as { createdBy: string | null }[])
    .map((v) => ({ ...v, createdBy: userName(v.createdBy) }));
}
export function recipeVersionData(id: string, version: number) {
  const v = db().prepare("SELECT data FROM recipe_versions WHERE recipe_id = ? AND version = ? ORDER BY created_at DESC LIMIT 1").get(id, version) as { data: string } | undefined;
  return v ? normalizeRecipe(JSON.parse(v.data)) : null;
}

export function duplicateRecipe(actor: Actor, id: string, name?: string) {
  const row = getRecipeRow(id);
  if (!row) throw new AppError("not_found", 404);
  return createRecipe(actor, { name: name ?? `${row.name} (copie)`, templateId: row.template_id, data: JSON.parse(row.data) });
}

/**
 * Mise en production : la recette validée devient la configuration de production de son aventure.
 * Les clés lues par le site et le pipeline actuel (scenePrompt, aspectRatio, durationSeconds, resolution) sont
 * recalculées depuis la recette ; la recette complète est rangée sous production.recipe.
 */
export function promoteRecipe(actor: Actor, id: string, templateId?: string) {
  const row = getRecipeRow(id);
  if (!row) throw new AppError("not_found", 404);
  if (row.status !== "validated") throw new AppError("recipe_not_validated");
  const target = templateId ?? row.template_id;
  if (!target) throw new AppError("recipe_no_template");
  const tpl = db().prepare("SELECT id, slug, production FROM templates WHERE id = ?").get(target) as { id: string; slug: string; production: string } | undefined;
  if (!tpl) throw new AppError("not_found", 404);
  const recipe: Recipe = normalizeRecipe(JSON.parse(row.data));
  const first = recipe.segments.find((s) => s.kind === "generated");
  const previous = JSON.parse(tpl.production || "{}") as Record<string, unknown>;
  const production = {
    ...previous,
    scenePrompt: first && first.kind === "generated" ? (first.image?.prompt || first.video.prompt) : previous.scenePrompt ?? "",
    wardrobe: recipe.wardrobe || previous.wardrobe || "",
    musicMood: recipe.audio.music.mood || previous.musicMood || "",
    aspectRatio: recipe.aspectRatio,
    resolution: recipe.resolution,
    durationSeconds: totalSeconds(recipe),
    recipe,
    recipeId: row.id,
    recipeVersion: row.version,
  };
  tx(() => {
    db().prepare("UPDATE templates SET production = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(production), nowIso(), tpl.id);
    db().prepare("UPDATE recipes SET promoted_at = ?, template_id = ? WHERE id = ?").run(nowIso(), tpl.id, id);
  });
  audit(actor, "recipe.promote", `Recette « ${row.name} » v${row.version} mise en production sur ${tpl.slug}`, "template", tpl.id, { recipeId: id, version: row.version });
  return toRecipeView(getRecipeRow(id)!);
}
