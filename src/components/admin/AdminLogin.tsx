"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";

/**
 * Connexion au centre de contrôle.
 * - Premier démarrage (aucun compte) : création du compte propriétaire avec le mot de passe d'installation.
 * - Ensuite : e-mail + mot de passe personnel. Le mot de passe d'installation seul reste accepté en développement.
 */
export function AdminLogin({ setupNeeded }: { setupNeeded: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "setup">(setupNeeded ? "setup" : "login");
  const [form, setForm] = useState({ email: "", password: "", setupPassword: "", name: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "setup") await api("/api/admin/setup", { body: { setupPassword: form.setupPassword, name: form.name, email: form.email, password: form.password } });
      else await api("/api/admin/login", { body: { email: form.email || undefined, password: form.password } });
      router.refresh();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setError(
        err instanceof ApiError && err.status === 429 ? "Trop d'essais. Réessayez dans quelques minutes."
          : code === "password_too_short" ? "Mot de passe trop court (12 caractères minimum)."
          : code === "email_invalid" ? "Adresse e-mail invalide."
          : code === "name_required" ? "Indiquez votre prénom."
          : mode === "setup" ? "Mot de passe d'installation incorrect."
          : "Mot de passe incorrect."
      );
      setBusy(false);
    }
  };

  return (
    <main className="cc flex min-h-dvh items-center justify-center bg-night p-6">
      <form className="w-full max-w-sm rounded-[1.4rem] bg-paper p-8 shadow-[var(--shadow-lift)]" onSubmit={submit}>
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-apricot-deep">MyPetMovie</p>
        <h1 className="mt-1 font-display text-[1.7rem] font-semibold">Centre de contrôle</h1>
        {mode === "setup" ? (
          <>
            <p className="mt-2 text-ink-soft">Premier démarrage : créez le compte propriétaire. Le mot de passe d&apos;installation est celui du fichier de configuration (ADMIN_PASSWORD).</p>
            <label className="cc-label mt-5" htmlFor="setup-password">Mot de passe d&apos;installation</label>
            <input id="setup-password" type="password" required className="cc-input" value={form.setupPassword} onChange={set("setupPassword")} />
            <label className="cc-label mt-4" htmlFor="setup-name">Votre prénom et nom</label>
            <input id="setup-name" required autoComplete="name" className="cc-input" value={form.name} onChange={set("name")} />
            <label className="cc-label mt-4" htmlFor="admin-email">E-mail</label>
            <input id="admin-email" type="email" required autoComplete="username" className="cc-input" value={form.email} onChange={set("email")} />
            <label className="cc-label mt-4" htmlFor="admin-password">Choisissez un mot de passe <span className="cc-hint">12 caractères minimum</span></label>
            <input id="admin-password" type="password" required minLength={12} autoComplete="new-password" className="cc-input" value={form.password} onChange={set("password")} />
          </>
        ) : (
          <>
            <label className="cc-label mt-6" htmlFor="admin-email">E-mail</label>
            <input id="admin-email" type="email" autoComplete="username" className="cc-input" value={form.email} onChange={set("email")} />
            <label className="cc-label mt-4" htmlFor="admin-password">Mot de passe</label>
            <input id="admin-password" type="password" required autoComplete="current-password" className="cc-input" value={form.password} onChange={set("password")} />
          </>
        )}
        {error && <p role="alert" className="mt-3 font-semibold text-danger">{error}</p>}
        <button type="submit" className="cc-btn cc-btn-primary mt-6 w-full !min-h-11" disabled={busy}>{mode === "setup" ? "Créer mon compte" : "Se connecter"}</button>
        {setupNeeded && (
          <button type="button" className="mt-3 w-full text-sm font-bold text-ink-soft underline" onClick={() => { setMode(mode === "setup" ? "login" : "setup"); setError(""); }}>
            {mode === "setup" ? "Plus tard : se connecter avec le mot de passe d'installation" : "Créer le compte propriétaire"}
          </button>
        )}
      </form>
    </main>
  );
}
