import "server-only";
import { randomUUID } from "node:crypto";
import { db, newId, nowIso } from "./db";

/**
 * File de tâches asynchrones, persistée dans SQLite (table tasks).
 *
 * - Une tâche est prise par un seul travailleur grâce à un « bail » (lease) posé par une mise à jour atomique :
 *   deux serveurs sur la même base (ex. :3000 et :3001) ne traitent jamais la même tâche en même temps.
 * - Reprise après interruption : une tâche « running » dont le bail a expiré (serveur arrêté, plantage) redevient
 *   disponible et est reprise, dans la limite de max_attempts.
 * - Échecs : nouvel essai avec délai croissant ; au-delà de max_attempts, la tâche passe « failed ».
 * - Une tâche peut se déclarer « blocked » (ex. plafond de dépenses atteint) : elle attend une action humaine.
 *
 * Les gestionnaires sont enregistrés par type (registerTaskHandler) par les modules concernés
 * (production, laboratoire, marketing). Le travailleur tourne dans le processus du serveur (instrumentation.ts)
 * et peut aussi être déclenché à la main (runDueTasks).
 */

export type TaskStatus = "queued" | "running" | "done" | "failed" | "blocked" | "cancelled";
export interface TaskRow {
  id: string; type: string; status: TaskStatus; priority: number; payload: string; result: string | null; error: string | null;
  attempts: number; max_attempts: number; run_after_ms: number; lease_owner: string | null; lease_until_ms: number | null;
  parent_id: string | null; group_id: string | null; cost_estimate_cents: number; cost_actual_cents: number | null; simulated: number;
  created_by: string | null; created_at: string; updated_at: string; started_at: string | null; finished_at: string | null;
}

/** Résultat d'un gestionnaire : terminé, à refaire plus tard (attente d'un service), ou bloqué. */
export type TaskOutcome =
  | { status: "done"; result?: unknown; costActualCents?: number }
  | { status: "retry_later"; delayMs: number; note?: string }
  | { status: "blocked"; reason: string };

export type TaskHandler = (task: TaskRow, payload: Record<string, unknown>) => Promise<TaskOutcome>;

const g = globalThis as unknown as { __mpmTaskHandlers?: Map<string, TaskHandler>; __mpmWorker?: { id: string; timer: ReturnType<typeof setInterval> | null; busy: boolean } };
const handlers = (g.__mpmTaskHandlers ??= new Map());

export function registerTaskHandler(type: string, handler: TaskHandler) {
  handlers.set(type, handler);
}

export function enqueueTask(input: {
  type: string; payload?: unknown; priority?: number; maxAttempts?: number; runAfterMs?: number; parentId?: string | null;
  groupId?: string | null; costEstimateCents?: number; simulated?: boolean; createdBy?: string | null;
}): string {
  const id = newId(), now = nowIso();
  db().prepare(
    `INSERT INTO tasks (id, type, status, priority, payload, max_attempts, run_after_ms, parent_id, group_id, cost_estimate_cents, simulated, created_by, created_at, updated_at)
     VALUES (?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, input.type, input.priority ?? 0, JSON.stringify(input.payload ?? {}), input.maxAttempts ?? 3, input.runAfterMs ?? 0,
    input.parentId ?? null, input.groupId ?? null, input.costEstimateCents ?? 0, input.simulated === false ? 0 : 1, input.createdBy ?? null, now, now);
  return id;
}

export const getTask = (id: string) => db().prepare("SELECT * FROM tasks WHERE id = ?").get(id) as TaskRow | undefined;

/** Prend atomiquement la prochaine tâche disponible (ou une tâche abandonnée dont le bail a expiré). */
export function claimNextTask(owner: string, leaseMs = 120_000, types?: string[]): TaskRow | null {
  const now = Date.now();
  const typeFilter = types?.length ? `AND type IN (${types.map(() => "?").join(",")})` : "";
  const candidate = db().prepare(
    `SELECT id FROM tasks WHERE ((status = 'queued' AND run_after_ms <= ?) OR (status = 'running' AND lease_until_ms < ?)) ${typeFilter}
     ORDER BY priority DESC, created_at LIMIT 1`
  ).get(now, now, ...(types ?? [])) as { id: string } | undefined;
  if (!candidate) return null;
  // La condition est répétée dans l'UPDATE : si un autre travailleur l'a prise entre-temps, aucune ligne ne change.
  const res = db().prepare(
    `UPDATE tasks SET status = 'running', lease_owner = ?, lease_until_ms = ?, attempts = attempts + 1, started_at = COALESCE(started_at, ?), updated_at = ?
     WHERE id = ? AND ((status = 'queued' AND run_after_ms <= ?) OR (status = 'running' AND lease_until_ms < ?))`
  ).run(owner, now + leaseMs, nowIso(), nowIso(), candidate.id, now, now);
  return res.changes === 1 ? getTask(candidate.id)! : null;
}

function finish(task: TaskRow, owner: string, outcome: TaskOutcome) {
  const now = nowIso();
  const mine = "WHERE id = ? AND lease_owner = ?";
  if (outcome.status === "done") {
    db().prepare(`UPDATE tasks SET status = 'done', result = ?, cost_actual_cents = ?, error = NULL, lease_owner = NULL, lease_until_ms = NULL, finished_at = ?, updated_at = ? ${mine}`)
      .run(outcome.result === undefined ? null : JSON.stringify(outcome.result), outcome.costActualCents ?? null, now, now, task.id, owner);
  } else if (outcome.status === "retry_later") {
    // Attente d'un service externe : ce n'est pas un échec, l'essai n'est pas compté.
    db().prepare(`UPDATE tasks SET status = 'queued', attempts = attempts - 1, run_after_ms = ?, error = ?, lease_owner = NULL, lease_until_ms = NULL, updated_at = ? ${mine}`)
      .run(Date.now() + outcome.delayMs, outcome.note ?? null, now, task.id, owner);
  } else {
    db().prepare(`UPDATE tasks SET status = 'blocked', error = ?, attempts = attempts - 1, lease_owner = NULL, lease_until_ms = NULL, updated_at = ? ${mine}`)
      .run(outcome.reason, now, task.id, owner);
  }
}

function fail(task: TaskRow, owner: string, error: unknown) {
  const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
  const fresh = getTask(task.id);
  if (!fresh) return;
  const final = fresh.attempts >= fresh.max_attempts;
  const backoff = Math.min(10 * 60_000, 5_000 * 2 ** (fresh.attempts - 1));
  db().prepare(
    `UPDATE tasks SET status = ?, error = ?, run_after_ms = ?, lease_owner = NULL, lease_until_ms = NULL, finished_at = ?, updated_at = ? WHERE id = ? AND lease_owner = ?`
  ).run(final ? "failed" : "queued", message, Date.now() + backoff, final ? nowIso() : null, nowIso(), task.id, owner);
}

/** Exécute une tâche prise : appelle son gestionnaire et enregistre le résultat. */
export async function runTask(task: TaskRow, owner: string) {
  const handler = handlers.get(task.type);
  if (!handler) {
    // Aucun gestionnaire dans ce processus (module pas encore chargé) : on rend la tâche sans compter l'essai.
    finish(task, owner, { status: "retry_later", delayMs: 5_000, note: `Aucun gestionnaire pour « ${task.type} » dans ce serveur` });
    return;
  }
  try {
    finish(task, owner, await handler(task, JSON.parse(task.payload || "{}")));
  } catch (e) {
    fail(task, owner, e);
  }
}

/** Traite les tâches disponibles (au plus `max`). Utilisé par le travailleur et par le bouton « Traiter maintenant ». */
export async function runDueTasks(max = 5, owner = workerId()): Promise<number> {
  if (!handlers.size) return 0;
  let n = 0;
  while (n < max) {
    const task = claimNextTask(owner, 120_000, [...handlers.keys()]);
    if (!task) break;
    await runTask(task, owner);
    n++;
  }
  return n;
}

export function workerId() {
  g.__mpmWorker ??= { id: `${process.pid}-${randomUUID().slice(0, 8)}`, timer: null, busy: false };
  return g.__mpmWorker.id;
}

/** Démarre le travailleur de fond (une seule fois par processus). */
export function startWorker(intervalMs = 2_000) {
  workerId();
  const w = g.__mpmWorker!;
  if (w.timer) return;
  w.timer = setInterval(async () => {
    if (w.busy) return;
    w.busy = true;
    try {
      await runDueTasks(3, w.id);
    } catch (e) {
      console.error("[tasks] erreur du travailleur", e);
    } finally {
      w.busy = false;
    }
  }, intervalMs);
  w.timer.unref?.();
}

export const workerRunning = () => Boolean(g.__mpmWorker?.timer);

// ───────── gestion manuelle ─────────
export function retryTask(id: string) {
  db().prepare("UPDATE tasks SET status = 'queued', attempts = 0, run_after_ms = 0, error = NULL, finished_at = NULL, updated_at = ? WHERE id = ? AND status IN ('failed', 'blocked', 'cancelled')")
    .run(nowIso(), id);
}
export function cancelTask(id: string) {
  db().prepare("UPDATE tasks SET status = 'cancelled', lease_owner = NULL, lease_until_ms = NULL, finished_at = ?, updated_at = ? WHERE id = ? AND status IN ('queued', 'blocked', 'failed')")
    .run(nowIso(), nowIso(), id);
}
export function listTasks(filter: { status?: string; groupId?: string; limit?: number } = {}) {
  const where: string[] = [], args: string[] = [];
  if (filter.status) { where.push("status = ?"); args.push(filter.status); }
  if (filter.groupId) { where.push("group_id = ?"); args.push(filter.groupId); }
  return db().prepare(`SELECT * FROM tasks ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY created_at DESC LIMIT ${Math.min(500, filter.limit ?? 200)}`).all(...args) as unknown as TaskRow[];
}
export function taskCounts() {
  return db().prepare("SELECT status, COUNT(*) AS n FROM tasks GROUP BY status").all() as { status: string; n: number }[];
}
