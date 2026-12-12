import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { FinanceAssumptions, ModelEntry } from "@/lib/costing";
import { db } from "./db";

/**
 * Catalogue des modèles IA (prix publics des API, statut gratuit dans Magnific) et hypothèses financières.
 * Valeurs par défaut dans content/*.json ; les modifications faites dans le centre de contrôle sont enregistrées
 * dans la table settings (clés « models » et « finance ») et prennent le dessus.
 */
const readContent = <T,>(file: string): T => JSON.parse(readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), "content", file), "utf8")) as T;

const getSetting = <T,>(key: string): T | null => {
  const row = db().prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : null;
};
const putSetting = (key: string, value: unknown) =>
  db().prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));

export function defaultModels(): { checkedAt: string; models: ModelEntry[] } {
  return readContent("models.catalog.json");
}
export function getModels(): ModelEntry[] {
  return getSetting<ModelEntry[]>("models") ?? defaultModels().models;
}
export function setModels(models: ModelEntry[]) {
  putSetting("models", models);
}

export function defaultFinance(): FinanceAssumptions {
  const raw = readContent<FinanceAssumptions & { _comment?: string }>("finance.defaults.json");
  delete raw._comment;
  return raw;
}
export function getFinance(): FinanceAssumptions {
  const saved = getSetting<Partial<FinanceAssumptions>>("finance");
  const d = defaultFinance();
  return saved ? { ...d, ...saved, stripe: { ...d.stripe, ...saved.stripe }, attempts: { ...d.attempts, ...saved.attempts }, perOrderEur: { ...d.perOrderEur, ...saved.perOrderEur }, monthly: { ...d.monthly, ...saved.monthly }, defaultModels: { ...d.defaultModels, ...saved.defaultModels }, sources: { ...d.sources, ...saved.sources } } : d;
}
export function setFinance(value: FinanceAssumptions) {
  putSetting("finance", value);
}
