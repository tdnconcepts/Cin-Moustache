import "server-only";
import { db, newId, nowIso } from "./db";
import { currentActor, requireActor } from "./auth";
import { env } from "./env";
import { AppError } from "./errors";
import { getOrderById, syncJob, syncOrder, type JobRow, type OrderRow } from "./orders";
import { resolveGenerationProvider } from "./providers/generation";
import { getLimits } from "./settings";
import type { JobKind } from "@/lib/types";

/**
 * Données de l'administration (commandes, générations, statistiques).
 * L'authentification est dans auth.ts (comptes individuels) ; ces deux fonctions restent pour compatibilité.
 */
export const isAdmin = async () => (await currentActor()) !== null;
export const requireAdmin = () => requireActor();

// ───────────────────────── données ─────────────────────────

/** Met à jour toutes les générations en cours (à la place d'un worker, tant qu'il n'y en a pas). */
export async function syncAllPending() {
  const pending = db().prepare("SELECT * FROM orders WHERE status IN ('preview_pending', 'video_pending')").all() as unknown as OrderRow[];
  for (const order of pending) await syncOrder(order);
  const tests = db().prepare("SELECT * FROM generation_jobs WHERE order_id IS NULL AND status IN ('queued', 'processing')").all() as unknown as JobRow[];
  for (const job of tests) await syncJob(job);
}

export function listOrders(status?: string) {
  const where = status ? "WHERE o.status = ?" : "WHERE o.status != 'draft' OR EXISTS (SELECT 1 FROM photos p WHERE p.order_id = o.id)";
  const max = getLimits().maxGenerationAttempts;
  const rows = db()
    .prepare(
      `SELECT o.id, o.ref, o.status, o.email, o.created_at AS createdAt, o.paid_at AS paidAt, o.upgrade_4k AS upgrade4k,
        t.slug AS templateSlug, json_extract(t.translations, '$.fr.title') AS templateTitle,
        (SELECT COUNT(*) FROM animals a WHERE a.order_id = o.id) AS animals,
        (SELECT COALESCE(SUM(p.amount_cents), 0) FROM payments p WHERE p.order_id = o.id AND p.status = 'succeeded') AS paidCents,
        (SELECT COALESCE(SUM(COALESCE(j.actual_cost_cents, j.estimated_cost_cents)), 0) FROM generation_jobs j WHERE j.order_id = o.id) AS costCents,
        (SELECT COALESCE(MAX(j.attempt), 0) FROM generation_jobs j WHERE j.order_id = o.id AND j.kind = 'video') AS videoAttempts
       FROM orders o LEFT JOIN templates t ON t.id = o.template_id ${where} ORDER BY o.created_at DESC LIMIT 200`
    )
    .all(...(status ? [status] : [])) as { status: string; videoAttempts: number }[];
  // « À traiter » : film payé en échec que le client ne peut plus relancer lui-même (plafond d'essais atteint).
  return rows.map((r) => ({ ...r, needsAttention: r.status === "video_failed" && r.videoAttempts >= max }));
}

export function orderDetail(id: string) {
  const order = getOrderById(id);
  if (!order) throw new AppError("not_found", 404);
  const d = db();
  return {
    order: {
      id: order.id, ref: order.ref, status: order.status, email: order.email, locale: order.locale,
      customPrompt: order.custom_prompt, watermark: order.watermark === 1, upgrade4k: order.upgrade_4k === 1,
      createdAt: order.created_at, paidAt: order.paid_at,
    },
    template: order.template_id
      ? d.prepare("SELECT slug, json_extract(translations, '$.fr.title') AS title, poster_url AS posterUrl FROM templates WHERE id = ?").get(order.template_id)
      : null,
    animals: (d.prepare("SELECT id, name, species FROM animals WHERE order_id = ? ORDER BY position").all(id) as { id: string }[]).map((a) => ({
      ...a,
      photos: (d.prepare("SELECT id FROM photos WHERE animal_id = ? ORDER BY created_at").all(a.id) as { id: string }[]).map((p) => ({
        id: p.id,
        url: `/api/admin/orders/${id}/photos/${p.id}`,
      })),
    })),
    jobs: listJobs({ orderId: id }),
    payments: d.prepare("SELECT id, provider, method, amount_cents AS amountCents, currency, status, items, is_test AS isTest, created_at AS createdAt FROM payments WHERE order_id = ? ORDER BY created_at").all(id),
    emails: d.prepare("SELECT id, kind, to_email AS toEmail, subject, body, created_at AS createdAt FROM emails WHERE order_id = ? ORDER BY created_at").all(id),
  };
}

export function listJobs(filter: { orderId?: string; failedOnly?: boolean } = {}) {
  const where: string[] = [];
  const args: string[] = [];
  if (filter.orderId) {
    where.push("j.order_id = ?");
    args.push(filter.orderId);
  }
  if (filter.failedOnly) where.push("j.status = 'failed'");
  return db()
    .prepare(
      `SELECT j.id, j.order_id AS orderId, o.ref AS orderRef, j.kind, j.provider, j.provider_job_id AS providerJobId, j.status, j.progress,
        j.attempt, j.simulated, j.estimated_cost_cents AS estimatedCostCents, j.actual_cost_cents AS actualCostCents,
        j.error_code AS errorCode, j.error_message AS errorMessage, j.created_at AS createdAt, j.completed_at AS completedAt,
        CASE WHEN j.result_file IS NOT NULL THEN '/api/admin/jobs/' || j.id || '/result' END AS resultUrl,
        o.status AS orderStatus
       FROM generation_jobs j LEFT JOIN orders o ON o.id = j.order_id
       ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY j.created_at DESC LIMIT 300`
    )
    .all(...args);
}

export function stats() {
  const d = db();
  const one = <T>(sql: string) => d.prepare(sql).get() as T;
  const byStatus = d.prepare("SELECT status, COUNT(*) AS n FROM orders GROUP BY status").all() as { status: string; n: number }[];
  const count = (...s: string[]) => byStatus.filter((r) => s.includes(r.status)).reduce((a, r) => a + r.n, 0);
  const previews = count("preview_ready", "video_pending", "video_failed", "video_ready");
  const paid = one<{ n: number }>("SELECT COUNT(*) AS n FROM orders WHERE paid_at IS NOT NULL").n;
  const jobs = one<{ total: number; failed: number; active: number; est: number; act: number; avgMs: number | null }>(
    `SELECT COUNT(*) AS total, COALESCE(SUM(status = 'failed'), 0) AS failed, COALESCE(SUM(status IN ('queued', 'processing')), 0) AS active,
      COALESCE(SUM(estimated_cost_cents), 0) AS est, COALESCE(SUM(actual_cost_cents), 0) AS act,
      AVG(CASE WHEN status = 'completed' AND kind = 'video' THEN (julianday(completed_at) - julianday(created_at)) * 86400000 END) AS avgMs
     FROM generation_jobs`
  );
  const revenue = one<{ cents: number; test: number }>(
    "SELECT COALESCE(SUM(amount_cents), 0) AS cents, COALESCE(SUM(CASE WHEN is_test = 1 THEN amount_cents ELSE 0 END), 0) AS test FROM payments WHERE status = 'succeeded'"
  );
  const top = d
    .prepare(
      `SELECT json_extract(t.translations, '$.fr.title') AS title, COUNT(*) AS n FROM orders o JOIN templates t ON t.id = o.template_id
       WHERE o.status != 'draft' GROUP BY t.id ORDER BY n DESC LIMIT 5`
    )
    .all();
  return {
    orders: { total: count("draft", "preview_pending", "preview_failed", "preview_ready", "video_pending", "video_failed", "video_ready"), drafts: count("draft"), previews, paid, delivered: count("video_ready"), failed: count("preview_failed", "video_failed"), inProgress: count("preview_pending", "video_pending") },
    conversion: previews > 0 ? paid / previews : null,
    jobs: { total: jobs.total, failed: jobs.failed, active: jobs.active, failureRate: jobs.total ? jobs.failed / jobs.total : 0, estimatedCostCents: jobs.est, actualCostCents: jobs.act, avgVideoMs: jobs.avgMs },
    revenue: { cents: revenue.cents, testCents: revenue.test },
    topTemplates: top,
    modes: { generation: env.generationProvider, videoGeneration: env.videoGenerationProvider, paidScope: env.paidGenerationScope, payment: env.paymentProvider, email: env.emailProvider, allowPaidGeneration: env.allowPaidGeneration },
  };
}

/** Lance un job de test sans commande, pour vérifier la chaîne de génération (ou la simulation d'échec). */
export async function createTestJob(kind: JobKind, templateSlug: string) {
  const provider = resolveGenerationProvider();
  const { providerJobId, estimatedCostCents } = await provider.submit({
    kind,
    orderId: null,
    templateSlug,
    scenePrompt: "admin test job",
    customPrompt: null,
    animals: [],
    output: { aspectRatio: "9:16", durationSeconds: 20, resolution: "1080p" },
  });
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO generation_jobs (id, order_id, kind, provider, provider_job_id, status, progress, attempt, simulated, estimated_cost_cents, created_at, updated_at)
       VALUES (?, NULL, ?, ?, ?, 'queued', 0, 1, ?, ?, ?, ?)`
    )
    .run(newId(), kind, provider.id, providerJobId, provider.simulated ? 1 : 0, estimatedCostCents, now, now);
}

export function listEmails() {
  return db()
    .prepare(
      `SELECT e.id, e.kind, e.to_email AS toEmail, e.subject, e.body, e.link, e.provider, e.created_at AS createdAt, o.ref AS orderRef
       FROM emails e LEFT JOIN orders o ON o.id = e.order_id ORDER BY e.created_at DESC LIMIT 100`
    )
    .all();
}
