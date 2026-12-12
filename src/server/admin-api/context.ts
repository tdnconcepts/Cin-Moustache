import "server-only";
import type { Actor } from "../auth";

/** Contexte passé à chaque module de l'API d'administration (une section = un module). */
export interface AdminCtx {
  request: Request;
  method: string;
  /** Segments après /api/admin/ — ex. ["lab", "runs", "<id>"] */
  path: string[];
  url: URL;
  actor: Actor;
  /** Corps JSON (objet vide si absent ou invalide). */
  body: <T = Record<string, unknown>>() => Promise<T>;
}

/** Renvoie une Response si la route appartient au module, sinon null (le module suivant est essayé). */
export type AdminHandler = (ctx: AdminCtx) => Promise<Response | null> | Response | null;
