import { adminReachable, countUsers, login, logout, requireActor, setupOwner } from "@/server/auth";
import { handle as commerce } from "@/server/admin-api/commerce";
import type { AdminCtx, AdminHandler } from "@/server/admin-api/context";
import { handle as core } from "@/server/admin-api/core";
import { handle as finance } from "@/server/admin-api/finance";
import { handle as lab } from "@/server/admin-api/lab";
import { handle as marketing } from "@/server/admin-api/marketing";
import { handle as production } from "@/server/admin-api/production";
import { handle as studio } from "@/server/admin-api/studio";
import { handle as team } from "@/server/admin-api/team";
import { AppError, handle, json } from "@/server/errors";
import "@/server/task-handlers";
import { clientAddress } from "@/server/limits";

/**
 * API du centre de contrôle. Tout exige une session (compte individuel), sauf l'état d'installation, la création
 * du compte propriétaire et la connexion. Chaque section a son module dans src/server/admin-api/.
 * L'accès réseau est limité à cette machine par défaut (voir src/server/auth.ts).
 */
type Ctx = { params: Promise<{ path: string[] }> };

const MODULES: AdminHandler[] = [core, team, lab, studio, production, finance, marketing, commerce];

async function route(request: Request, ctx: Ctx): Promise<Response> {
  const { path } = await ctx.params;
  const method = request.method;
  const body = async <T,>() => ((await request.json().catch(() => ({}))) ?? {}) as T;

  if (path[0] === "status" && method === "GET") {
    if (!adminReachable(request.headers)) throw new AppError("admin_remote_disabled", 403);
    return json({ setupNeeded: countUsers() === 0 });
  }
  if (path[0] === "setup" && method === "POST") {
    await setupOwner(await body(), clientAddress(request));
    return json({ ok: true });
  }
  if (path[0] === "login" && method === "POST") {
    const input = await body<{ email?: unknown; password?: unknown }>();
    await login({ email: input.email ? String(input.email) : undefined, password: String(input.password ?? "") }, clientAddress(request));
    return json({ ok: true });
  }
  if (path[0] === "logout" && method === "POST") return await logout(), json({ ok: true });

  const actor = await requireActor();
  const context: AdminCtx = { request, method, path, url: new URL(request.url), actor, body };
  for (const mod of MODULES) {
    const res = await mod(context);
    if (res) return res;
  }
  throw new AppError("not_found", 404);
}

const entry = (request: Request, ctx: Ctx) => handle(() => route(request, ctx));
export { entry as GET, entry as POST, entry as PUT, entry as DELETE, entry as PATCH };
