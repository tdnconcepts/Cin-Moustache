/** Petit client HTTP du navigateur vers notre API. Les erreurs portent un code traduisible (errors.<code>). */
export class ApiError extends Error {
  constructor(public code: string, public status: number) {
    super(code);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? (init.body || init.form ? "POST" : "GET"),
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
      body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("network", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? "unexpected", res.status);
  return data as T;
}

export const DRAFT_KEY = "mpm.draft";
