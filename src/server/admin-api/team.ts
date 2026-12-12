import "server-only";
import {
  addComment, changeOwnPassword, createUser, deleteComment, listAudit, listComments, listSessions, listUsers,
  remoteAccessConfig, resetUserPassword, setUserDisabled,
} from "../auth";
import { AppError, json } from "../errors";
import type { AdminHandler } from "./context";

/** Équipe : personne connectée, comptes, sessions, journal des actions, commentaires. */
export const handle: AdminHandler = async ({ method, path, url, body, actor }) => {
  const [a, b, c] = path;

  if (a === "me" && method === "GET") return json({ actor, remote: remoteAccessConfig() });
  if (a === "me" && b === "password" && method === "POST") {
    const input = await body<{ current?: string; next?: string }>();
    changeOwnPassword(actor, String(input.current ?? ""), String(input.next ?? ""));
    return json({ ok: true });
  }

  if (a === "team") {
    if (!b && method === "GET") return json({ users: listUsers(), sessions: actor.role === "owner" ? listSessions() : [], remote: remoteAccessConfig() });
    if (actor.role !== "owner") throw new AppError("forbidden", 403);
    if (!b && method === "POST") return json(createUser(actor, await body()), 201);
    if (b && c === "reset-password" && method === "POST") return json(resetUserPassword(actor, b));
    if (b && c === "disable" && method === "POST") return setUserDisabled(actor, b, true), json({ ok: true });
    if (b && c === "enable" && method === "POST") return setUserDisabled(actor, b, false), json({ ok: true });
  }

  if (a === "audit" && method === "GET") {
    return json({ entries: listAudit({ targetType: url.searchParams.get("type") ?? undefined, targetId: url.searchParams.get("id") ?? undefined, limit: Number(url.searchParams.get("limit") ?? 200) }) });
  }

  if (a === "comments") {
    if (!b && method === "GET") {
      const type = url.searchParams.get("type") ?? "", id = url.searchParams.get("id") ?? "";
      return json({ comments: listComments(type, id) });
    }
    if (!b && method === "POST") {
      const input = await body<{ type?: string; id?: string; body?: string }>();
      addComment(actor, String(input.type ?? ""), String(input.id ?? ""), String(input.body ?? ""));
      return json({ comments: listComments(String(input.type), String(input.id)) }, 201);
    }
    if (b && method === "DELETE") return deleteComment(actor, b), json({ ok: true });
  }

  return null;
};
