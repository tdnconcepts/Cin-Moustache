/**
 * Erreur métier : un code stable (traduit côté interface via messages/<locale>.json -> errors.<code>)
 * et un statut HTTP. Ne contient jamais de détail technique sensible.
 */
export class AppError extends Error {
  constructor(
    public code: string,
    public status = 400
  ) {
    super(code);
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Enveloppe un gestionnaire de route : transforme les AppError en réponses JSON propres. */
export async function handle(fn: () => Promise<Response> | Response): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AppError) return json({ error: e.code }, e.status);
    console.error("[api] erreur inattendue", e);
    return json({ error: "unexpected" }, 500);
  }
}
