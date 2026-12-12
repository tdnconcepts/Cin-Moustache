/** Tables et colonnes propres à la section « production » (exécutées par db.ts au démarrage, additives uniquement). */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS fal_jobs (            -- état des générations envoyées à fal.ai (Magi-2) ; sert aussi de registre de dépense
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  order_id TEXT,                                 -- NULL pour un essai lancé depuis l'administration
  request_id TEXT,
  status_url TEXT,
  response_url TEXT,
  duration_s INTEGER NOT NULL,
  cost_usd_cents INTEGER NOT NULL,               -- coût réservé avant l'envoi (0 si fal a refusé la demande à l'entrée)
  state TEXT NOT NULL,                           -- submitting | queued | processing | completed | failed
  created_at_ms INTEGER NOT NULL,
  last_poll_ms INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  error_message TEXT,
  result_file TEXT
);
`;
/** Colonnes ajoutées à des tables existantes : [table, colonne, définition SQL]. */
export const COLUMNS: [string, string, string][] = [
  // 1 si le film de cette commande peut partir chez le vrai fournisseur (paiement fait depuis ce PC, ou portée « all »).
  ["orders", "real_generation", "INTEGER NOT NULL DEFAULT 0"],
  // Essais de l'administration : réglages utilisés (JSON : durée, prompt, aventure, vidéo de référence…).
  ["generation_jobs", "test_info", "TEXT"],
];
