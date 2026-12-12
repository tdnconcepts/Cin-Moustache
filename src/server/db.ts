import "server-only";
import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { env } from "./env";
import { WORKSPACE_SCHEMA } from "./schema-workspace";
import * as commerceSchema from "./schema/commerce";
import * as financeSchema from "./schema/finance";
import * as labSchema from "./schema/lab";
import * as marketingSchema from "./schema/marketing";
import * as productionSchema from "./schema/production";
import * as studioSchema from "./schema/studio";

/** Schémas des sections du centre de contrôle (chaque section possède son fichier). */
const SECTION_SCHEMAS = [labSchema, studioSchema, productionSchema, financeSchema, marketingSchema, commerceSchema];

/**
 * Persistance : SQLite intégré à Node (node:sqlite), sans dépendance native à compiler.
 * Tout l'accès SQL passe par les modules de src/server ; pour passer à Postgres plus tard,
 * ce sont ces modules (et ce fichier) qu'il faudra adapter, pas le site.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',          -- draft | published
  sort INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  is_custom INTEGER NOT NULL DEFAULT 0,          -- aventure « sur mesure » (texte libre du client)
  ideal_for_groups INTEGER NOT NULL DEFAULT 0,
  translations TEXT NOT NULL,                    -- JSON { fr: {title, tagline, description}, ... }
  poster_url TEXT,
  video_url TEXT,
  species TEXT NOT NULL,                         -- JSON ["cat","dog",...]
  min_animals INTEGER NOT NULL DEFAULT 1,
  max_animals INTEGER NOT NULL DEFAULT 3,
  production TEXT NOT NULL DEFAULT '{}',         -- JSON libre destiné au pipeline de génération
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL UNIQUE,               -- SHA-256 du jeton d'accès : le jeton lui-même n'est jamais stocké
  status TEXT NOT NULL DEFAULT 'draft',
  locale TEXT NOT NULL DEFAULT 'fr',
  template_id TEXT,
  custom_prompt TEXT,
  email TEXT,
  watermark INTEGER NOT NULL DEFAULT 1,
  upgrade_4k INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT,
  ready_email_sent INTEGER NOT NULL DEFAULT 0,
  share_id TEXT UNIQUE,                          -- identifiant public du film partagé (ne donne accès qu'à la vidéo)
  link_token_enc TEXT,                           -- jeton chiffré, pour pouvoir renvoyer le lien sécurisé par e-mail
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS animals (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  species TEXT NOT NULL DEFAULT 'cat'
);
CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  animal_id TEXT NOT NULL REFERENCES animals(id) ON DELETE CASCADE,
  file TEXT NOT NULL,                            -- clé de stockage privée
  width INTEGER, height INTEGER, bytes INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  order_id TEXT,                                 -- NULL pour les jobs de test lancés depuis l'admin
  kind TEXT NOT NULL,                            -- preview_image | video
  provider TEXT NOT NULL,
  provider_job_id TEXT NOT NULL,
  status TEXT NOT NULL,                          -- queued | processing | completed | failed
  progress REAL NOT NULL DEFAULT 0,
  attempt INTEGER NOT NULL DEFAULT 1,
  simulated INTEGER NOT NULL DEFAULT 1,
  estimated_cost_cents INTEGER NOT NULL DEFAULT 0,
  actual_cost_cents INTEGER,
  error_code TEXT,
  error_message TEXT,
  result_file TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jobs_order ON generation_jobs(order_id, kind, created_at);
CREATE TABLE IF NOT EXISTS mock_provider_jobs (  -- état interne du fournisseur de simulation (comme un service distant)
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  request TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  will_fail INTEGER NOT NULL DEFAULT 0,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  result_file TEXT
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_payment_id TEXT,
  method TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,                          -- succeeded | declined
  items TEXT NOT NULL,                           -- JSON [{code, amountCents}]
  is_test INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS emails (             -- boîte d'envoi : en simulation, rien ne part réellement
  id TEXT PRIMARY KEY,
  order_id TEXT,
  kind TEXT NOT NULL,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  provider TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (        -- compteurs anti-abus (voir limits.ts) ; la clé ne contient qu'une empreinte
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at_ms INTEGER NOT NULL
);
`;

/**
 * Colonnes ajoutées après la première version. Il n'y a pas encore d'outil de migration :
 * on ajoute simplement la colonne si elle manque (sans effet sur une base déjà à jour).
 */
const ADDED_COLUMNS: [table: string, column: string, definition: string][] = [
  ["orders", "photos_deleted_at", "TEXT"],                       // le client a demandé la suppression de ses photos
  ["orders", "failure_email_attempt", "INTEGER NOT NULL DEFAULT -1"], // dernier essai vidéo pour lequel l'e-mail d'échec est parti
];

function addMissingColumns(db: DatabaseSync) {
  for (const [table, column, definition] of [...ADDED_COLUMNS, ...SECTION_SCHEMAS.flatMap((m) => m.COLUMNS)]) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!columns.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

type SeedTemplate = {
  slug: string;
  category: string;
  featured?: boolean;
  custom?: boolean;
  idealForGroups?: boolean;
  fr: { title: string; tagline: string; description: string };
  species: string[];
  minAnimals: number;
  maxAnimals: number;
  production: Record<string, unknown>;
};

function seed(db: DatabaseSync) {
  const count = db.prepare("SELECT COUNT(*) AS n FROM templates").get() as { n: number };
  if (count.n > 0) return;
  const file = path.join(process.cwd(), "content", "templates.seed.json");
  const data = JSON.parse(readFileSync(file, "utf8")) as {
    categories: { id: string; fr: string }[];
    templates: SeedTemplate[];
  };
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO templates (id, slug, category, status, sort, featured, is_custom, ideal_for_groups, translations,
      poster_url, video_url, species, min_animals, max_animals, production, created_at, updated_at)
     VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  data.templates.forEach((t, i) => {
    insert.run(
      randomUUID(),
      t.slug,
      t.category,
      i,
      t.featured ? 1 : 0,
      t.custom ? 1 : 0,
      t.idealForGroups ? 1 : 0,
      JSON.stringify({ fr: t.fr }),
      `/media/templates/${t.slug}/poster.webp`,
      `/media/templates/${t.slug}/preview.mp4`,
      JSON.stringify(t.species),
      t.minAnimals,
      t.maxAnimals,
      JSON.stringify({ durationSeconds: 20, aspectRatio: "9:16", resolution: "1080p", ...t.production }),
      now,
      now
    );
  });
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('categories', ?)").run(
    JSON.stringify(data.categories.map((c) => ({ id: c.id, labels: { fr: c.fr } })))
  );
}

/**
 * Affiches d'illustration : quand public/media/templates/<slug>/example.webp existe, l'aventure l'utilise à la
 * place de son affiche dessinée d'origine. Sans effet si l'affiche a été changée dans l'administration, et
 * sans effet au deuxième passage. L'affiche dessinée (poster.webp) reste sur le disque : la simulation
 * d'aperçu s'en sert.
 */
function applyIllustrations(db: DatabaseSync) {
  // Chaque aventure n'est basculée qu'une fois : un retour volontaire à l'affiche dessinée est respecté.
  const done = db.prepare("SELECT value FROM settings WHERE key = 'illustrations'").get() as { value: string } | undefined;
  const seen = new Set<string>(done ? (JSON.parse(done.value) as string[]) : []);
  const rows = db.prepare("SELECT id, slug, poster_url AS posterUrl FROM templates").all() as { id: string; slug: string; posterUrl: string | null }[];
  const update = db.prepare("UPDATE templates SET poster_url = ? WHERE id = ?");
  let changed = false;
  for (const row of rows) {
    if (seen.has(row.slug) || !/^[a-z0-9-]+$/.test(row.slug)) continue;
    if (!existsSync(path.join(process.cwd(), "public", "media", "templates", row.slug, "example.webp"))) continue;
    if (row.posterUrl === `/media/templates/${row.slug}/poster.webp`) update.run(`/media/templates/${row.slug}/example.webp`, row.id);
    seen.add(row.slug);
    changed = true;
  }
  if (changed) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('illustrations', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify([...seen]));
  }
}

/**
 * Clips d'illustration : quand public/media/templates/<slug>/example.mp4 existe, l'aventure l'utilise à la place
 * du clip dessiné d'origine. Même règle que pour les affiches : une seule bascule par aventure, et un clip
 * changé dans l'administration n'est jamais remplacé.
 */
function applyIllustrationClips(db: DatabaseSync) {
  const done = db.prepare("SELECT value FROM settings WHERE key = 'illustration-clips'").get() as { value: string } | undefined;
  const seen = new Set<string>(done ? (JSON.parse(done.value) as string[]) : []);
  const rows = db.prepare("SELECT id, slug, video_url AS videoUrl FROM templates").all() as { id: string; slug: string; videoUrl: string | null }[];
  const update = db.prepare("UPDATE templates SET video_url = ? WHERE id = ?");
  let changed = false;
  for (const row of rows) {
    if (seen.has(row.slug) || !/^[a-z0-9-]+$/.test(row.slug)) continue;
    if (!existsSync(path.join(process.cwd(), "public", "media", "templates", row.slug, "example.mp4"))) continue;
    if (row.videoUrl === `/media/templates/${row.slug}/preview.mp4`) update.run(`/media/templates/${row.slug}/example.mp4`, row.id);
    seen.add(row.slug);
    changed = true;
  }
  if (changed) {
    db.prepare("INSERT INTO settings (key, value) VALUES ('illustration-clips', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify([...seen]));
  }
}

const globalForDb = globalThis as unknown as { __mpmDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!globalForDb.__mpmDb) {
    mkdirSync(env.dataDir, { recursive: true });
    const instance = new DatabaseSync(path.join(env.dataDir, "mypetmovie.db"));
    instance.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    instance.exec(SCHEMA);
    instance.exec(WORKSPACE_SCHEMA);
    for (const m of SECTION_SCHEMAS) if (m.SCHEMA.trim()) instance.exec(m.SCHEMA);
    addMissingColumns(instance);
    seed(instance);
    applyIllustrations(instance);
    applyIllustrationClips(instance);
    globalForDb.__mpmDb = instance;
  }
  return globalForDb.__mpmDb;
}

export const nowIso = () => new Date().toISOString();
export const newId = () => randomUUID();

/** Exécute fn dans une transaction. */
export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN");
  try {
    const out = fn();
    d.exec("COMMIT");
    return out;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}
