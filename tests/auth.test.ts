import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Faux cookies/en-têtes de requête Next.js : chaque test décide d'où vient la requête.
const jar = new Map<string, string>();
let requestHeaders = new Headers({ host: "localhost:3000" });
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (jar.has(k) ? { name: k, value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => void jar.set(k, v),
    delete: (k: string) => void jar.delete(k),
  }),
  headers: async () => requestHeaders,
}));

const auth = await import("@/server/auth");
const { db } = await import("@/server/db");
const { AppError } = await import("@/server/errors");

const code = async (fn: () => unknown) => {
  try {
    await fn();
    return "ok";
  } catch (e) {
    return e instanceof AppError || (e as { code?: unknown })?.code ? (e as { code: string }).code : String(e);
  }
};

beforeEach(() => {
  jar.clear();
  requestHeaders = new Headers({ host: "localhost:3000" });
  db().exec("DELETE FROM users; DELETE FROM sessions; DELETE FROM audit_log; DELETE FROM comments;");
  delete process.env.ADMIN_REMOTE_ACCESS;
  delete process.env.ADMIN_ALLOWED_HOSTS;
});
afterEach(() => vi.unstubAllEnvs());

describe("accès réseau à l'administration", () => {
  it("accepte cette machine et refuse un tunnel, un proxy ou un autre hôte", () => {
    expect(auth.isLocalRequest(new Headers({ host: "localhost:3000" }))).toBe(true);
    expect(auth.isLocalRequest(new Headers({ host: "127.0.0.1:3001", "x-forwarded-for": "::1" }))).toBe(true);
    expect(auth.isLocalRequest(new Headers({ host: "localhost:3000", "cf-connecting-ip": "1.2.3.4" }))).toBe(false);
    expect(auth.isLocalRequest(new Headers({ host: "localhost:3000", "x-forwarded-for": "8.8.8.8" }))).toBe(false);
    expect(auth.isLocalRequest(new Headers({ host: "abc.trycloudflare.com" }))).toBe(false);
  });

  it("n'ouvre l'accès à distance que sur demande explicite, et seulement pour les hôtes listés", () => {
    const remote = new Headers({ host: "admin.example.com", "cf-connecting-ip": "1.2.3.4" });
    expect(auth.adminReachable(remote)).toBe(false);
    process.env.ADMIN_REMOTE_ACCESS = "true";
    process.env.ADMIN_ALLOWED_HOSTS = "admin.example.com";
    expect(auth.adminReachable(remote)).toBe(true);
    expect(auth.adminReachable(new Headers({ host: "other.example.com", "cf-connecting-ip": "1.2.3.4" }))).toBe(false);
  });

  it("refuse la connexion depuis l'extérieur", async () => {
    requestHeaders = new Headers({ host: "abc.trycloudflare.com", "cf-connecting-ip": "1.2.3.4" });
    expect(await code(() => auth.login({ password: "mypetmovie-dev" }, "t1"))).toBe("admin_remote_disabled");
  });
});

describe("comptes individuels", () => {
  it("chiffre les mots de passe (scrypt) et les vérifie", () => {
    const h = auth.hashPassword("un-mot-de-passe-solide");
    expect(h).not.toContain("un-mot-de-passe-solide");
    expect(auth.verifyPassword("un-mot-de-passe-solide", h)).toBe(true);
    expect(auth.verifyPassword("autre", h)).toBe(false);
  });

  it("crée le compte propriétaire au premier démarrage, une seule fois", async () => {
    expect(await code(() => auth.setupOwner({ setupPassword: "faux", name: "A", email: "a@example.com", password: "x".repeat(12) }, "s1"))).toBe("unauthorized");
    expect(await code(() => auth.setupOwner({ setupPassword: "mypetmovie-dev", name: "A", email: "a@example.com", password: "court" }, "s2"))).toBe("password_too_short");
    await auth.setupOwner({ setupPassword: "mypetmovie-dev", name: "Alice", email: "Alice@Example.com", password: "mot-de-passe-12" }, "s3");
    expect(auth.countUsers()).toBe(1);
    const me = await auth.currentActor();
    expect(me).toMatchObject({ name: "Alice", email: "alice@example.com", role: "owner" });
    expect(await code(() => auth.setupOwner({ setupPassword: "mypetmovie-dev", name: "B", email: "b@example.com", password: "x".repeat(12) }, "s4"))).toBe("setup_done");
  });

  it("connexion par e-mail, mot de passe provisoire, suspension et dernier propriétaire", async () => {
    await auth.setupOwner({ setupPassword: "mypetmovie-dev", name: "Alice", email: "alice@example.com", password: "mot-de-passe-12" }, "s5");
    const alice = (await auth.currentActor())!;
    const { user, temporaryPassword } = auth.createUser(alice, { name: "Bob", email: "bob@example.com" });
    expect(user.role).toBe("member");
    jar.clear();
    expect(await code(() => auth.login({ email: "bob@example.com", password: "mauvais" }, "l1"))).toBe("unauthorized");
    await auth.login({ email: "bob@example.com", password: temporaryPassword }, "l2");
    expect((await auth.currentActor())?.name).toBe("Bob");
    expect(await code(() => auth.requireActor("owner"))).toBe("forbidden");

    auth.setUserDisabled(alice, user.id, true);
    expect(await auth.currentActor()).toBeNull(); // session révoquée
    expect(await code(() => auth.setUserDisabled(alice, alice.id!, true))).toBe("cannot_disable_self");

    const entries = auth.listAudit() as { summary: string; userName: string }[];
    expect(entries.some((e) => e.userName === "Alice" && e.summary.includes("Bob"))).toBe(true);
  });

  it("le mot de passe d'installation ne sert plus en production dès qu'un compte existe", async () => {
    await auth.login({ password: "mypetmovie-dev" }, "p1"); // développement, aucun compte : accepté
    expect((await auth.currentActor())?.name).toBe("Installation");
    await auth.setupOwner({ setupPassword: "mypetmovie-dev", name: "Alice", email: "alice@example.com", password: "mot-de-passe-12" }, "p2");
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();
    vi.stubEnv("ADMIN_PASSWORD", "un-autre-secret-de-prod");
    vi.stubEnv("SESSION_SECRET", "secret-de-session-assez-long");
    const prodAuth = await import("@/server/auth");
    jar.clear();
    expect(await code(() => prodAuth.login({ password: "un-autre-secret-de-prod" }, "p3"))).toBe("unauthorized");
  });
});

describe("commentaires", () => {
  it("ajout, lecture et suppression réservée à l'auteur ou au propriétaire", async () => {
    await auth.setupOwner({ setupPassword: "mypetmovie-dev", name: "Alice", email: "alice@example.com", password: "mot-de-passe-12" }, "c1");
    const alice = (await auth.currentActor())!;
    const bob = { ...auth.createUser(alice, { name: "Bob", email: "bob@example.com" }).user, role: "member" as const };
    const id = auth.addComment(alice, "recipe", "r1", "Plan 2 trop sombre");
    expect(auth.listComments("recipe", "r1")).toHaveLength(1);
    expect(await code(() => auth.deleteComment({ id: bob.id, name: "Bob", email: bob.email, role: "member" }, id))).toBe("forbidden");
    auth.deleteComment(alice, id);
    expect(auth.listComments("recipe", "r1")).toHaveLength(0);
    expect(await code(() => auth.addComment(alice, "recipe", "r1", "   "))).toBe("comment_empty");
  });
});
