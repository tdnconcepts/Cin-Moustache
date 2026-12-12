/**
 * Tables de l'espace de travail interne (centre de contrôle) : comptes, journal, commentaires, recettes,
 * laboratoire, file de tâches, production, marketing, parcours client.
 * Toutes additives (CREATE IF NOT EXISTS) : une base existante est complétée sans rien perdre.
 * Exécutées par db.ts après le schéma du site.
 */
export const WORKSPACE_SCHEMA = `
-- ── Comptes de l'équipe ──
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',          -- owner | member
  password_hash TEXT NOT NULL,                  -- scrypt (sel + empreinte)
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_login_at TEXT,
  disabled_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,              -- SHA-256 du jeton du cookie : le jeton n'est jamais stocké
  user_id TEXT,                                 -- NULL = session « installation » (mot de passe d'installation, développement)
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_seen_at TEXT,
  user_agent TEXT
);
-- ── Journal des actions : qui a fait quoi ──
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  user_name TEXT NOT NULL,
  action TEXT NOT NULL,                         -- ex. recipe.validate, lab.run.create, settings.update
  target_type TEXT,
  target_id TEXT,
  summary TEXT NOT NULL,
  details TEXT,                                 -- JSON
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_log(target_type, target_id);
-- ── Commentaires sur n'importe quel objet (aventure, recette, essai, commande…) ──
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  user_id TEXT,
  user_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  edited_at TEXT,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_comments_target ON comments(target_type, target_id, created_at);
-- ── Recettes de production (partagées par le laboratoire et le studio) ──
CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  template_id TEXT,                             -- aventure liée (peut être NULL : recette d'essai)
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',         -- draft | review | validated | archived
  version INTEGER NOT NULL DEFAULT 1,
  data TEXT NOT NULL,                           -- JSON (voir src/lib/recipe.ts)
  created_by TEXT,
  updated_by TEXT,
  review_requested_by TEXT,
  validated_by TEXT,
  validated_at TEXT,
  promoted_at TEXT,                             -- dernière mise en production sur l'aventure
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_recipes_template ON recipes(template_id);
CREATE TABLE IF NOT EXISTS recipe_versions (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  status TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_recipe_versions ON recipe_versions(recipe_id, version);
-- Historique des aventures (fiche catalogue complète à chaque enregistrement)
CREATE TABLE IF NOT EXISTS template_versions (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_template_versions ON template_versions(template_id, version);
-- ── Laboratoire ──
CREATE TABLE IF NOT EXISTS lab_references (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                    -- ex. chat-roux-01
  name TEXT NOT NULL,
  species TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',         -- injectée dans les prompts ({animal})
  origin TEXT NOT NULL DEFAULT '',              -- provenance et droit d'usage des photos
  difficulty TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  archived_at TEXT
);
CREATE TABLE IF NOT EXISTS lab_reference_photos (
  id TEXT PRIMARY KEY,
  reference_id TEXT NOT NULL,
  file TEXT NOT NULL,                           -- clé de stockage privée
  width INTEGER, height INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lab_runs (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                    -- R0001…
  recipe_id TEXT,
  recipe_version INTEGER,
  segment_id TEXT,                              -- plan de la recette
  method TEXT,                                  -- A | B | C | autre
  step TEXT NOT NULL,                           -- image | video | motion | film
  model_id TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'magnific-ui', -- magnific-ui | api | local
  reference_id TEXT,
  parent_run_id TEXT,
  prompt TEXT,
  negative TEXT,
  params TEXT NOT NULL DEFAULT '{}',
  credits_shown REAL,
  status TEXT NOT NULL DEFAULT 'submitted',     -- submitted | done | failed
  submitted_at TEXT,
  finished_at TEXT,
  elapsed_s INTEGER,
  waited_s INTEGER,
  theoretical TEXT,                             -- JSON coût API théorique
  selected INTEGER NOT NULL DEFAULT 0,          -- retenue comme meilleure génération du plan
  baseline INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '[]',
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lab_runs_recipe ON lab_runs(recipe_id, segment_id);
CREATE TABLE IF NOT EXISTS lab_outputs (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  file TEXT NOT NULL,
  kind TEXT NOT NULL,                           -- image | video
  width INTEGER, height INTEGER, duration REAL, bytes INTEGER,
  source TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lab_scores (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  user_id TEXT,
  user_name TEXT NOT NULL,
  fidelity INTEGER, motion INTEGER, realism INTEGER,
  defects TEXT NOT NULL DEFAULT '[]',
  note TEXT,
  preliminary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lab_films (
  id TEXT PRIMARY KEY,
  recipe_id TEXT,
  name TEXT NOT NULL,
  file TEXT,
  runs TEXT NOT NULL DEFAULT '[]',
  task_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  created_by TEXT,
  created_at TEXT NOT NULL
);
-- ── File de tâches asynchrones (production, montage, marketing) ──
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',        -- queued | running | done | failed | blocked | cancelled
  priority INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL DEFAULT '{}',
  result TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  run_after_ms INTEGER NOT NULL DEFAULT 0,
  lease_owner TEXT,
  lease_until_ms INTEGER,
  parent_id TEXT,
  group_id TEXT,
  cost_estimate_cents INTEGER NOT NULL DEFAULT 0,
  cost_actual_cents INTEGER,
  simulated INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_ready ON tasks(status, run_after_ms, priority);
CREATE INDEX IF NOT EXISTS idx_tasks_group ON tasks(group_id);
-- ── Productions de films (un film = plusieurs plans + montage) ──
CREATE TABLE IF NOT EXISTS productions (
  id TEXT PRIMARY KEY,
  order_id TEXT,                                -- NULL pour un test
  template_slug TEXT,
  recipe TEXT NOT NULL,                         -- instantané JSON de la recette utilisée
  status TEXT NOT NULL DEFAULT 'queued',        -- queued | running | assembling | completed | failed | blocked
  progress REAL NOT NULL DEFAULT 0,
  output_file TEXT,
  watermark INTEGER NOT NULL DEFAULT 1,
  simulated INTEGER NOT NULL DEFAULT 1,
  cost_estimate_cents INTEGER NOT NULL DEFAULT 0,
  cost_actual_cents INTEGER,
  error TEXT,
  input TEXT NOT NULL DEFAULT '{}',             -- animaux, photos de référence, options
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);
-- ── Marketing ──
CREATE TABLE IF NOT EXISTS marketing_assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                           -- clip | image | photo | music | sfx | font
  title TEXT NOT NULL,
  file TEXT NOT NULL,                           -- chemin dans le projet ou clé de stockage privée
  source TEXT NOT NULL DEFAULT '',
  license TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  meta TEXT NOT NULL DEFAULT '{}',
  created_by TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS marketing_renders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  format TEXT NOT NULL,                         -- montage | avant-apres | compilation | aventure | etapes
  spec TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  outputs TEXT NOT NULL DEFAULT '[]',
  task_id TEXT,
  error TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- ── Parcours client (mesure d'audience interne, sans donnée personnelle) ──
CREATE TABLE IF NOT EXISTS funnel_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                           -- visit | create_start | photos_added | preview_started | preview_ready | checkout_view | paid | film_ready | shared
  order_id TEXT,
  template_slug TEXT,
  device_hash TEXT,
  props TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_funnel ON funnel_events(name, created_at);
`;
