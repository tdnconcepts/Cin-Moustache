"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Activity, ago, Avatar, Card, errorCode, Field, Modal, Notice, PageHeader, Pill, Tabs, useActor, useLoad, useNav, useToast, when, type Any } from "../ui";

const ERR: Record<string, string> = {
  email_invalid: "Adresse e-mail invalide.",
  email_taken: "Un compte existe déjà avec cette adresse.",
  name_required: "Le prénom ou le nom est obligatoire.",
  password_too_short: "Mot de passe trop court (12 caractères minimum).",
  unauthorized: "Mot de passe actuel incorrect.",
  forbidden: "Action réservée au propriétaire.",
  last_owner: "Impossible : c'est le dernier propriétaire actif.",
  cannot_disable_self: "Vous ne pouvez pas suspendre votre propre compte.",
};

/** Équipe : comptes individuels, sessions ouvertes, journal des actions, mon compte. */
export function Team() {
  const nav = useNav();
  const tab = (nav.params.tab as "members" | "journal" | "me") ?? "members";
  return (
    <>
      <PageHeader title="Équipe" subtitle="Accès individuels, journal de qui a fait quoi, et votre compte." />
      <Tabs tabs={[["members", "Membres"], ["journal", "Journal des actions"], ["me", "Mon compte"]] as const} value={tab} onChange={(t) => nav.set({ tab: t === "members" ? null : t })} />
      {tab === "members" && <Members />}
      {tab === "journal" && <Card title="Journal des actions"><Activity limit={200} /></Card>}
      {tab === "me" && <MyAccount />}
    </>
  );
}

function Members() {
  const actor = useActor();
  const toast = useToast();
  const { data, reload } = useLoad<Any>("/api/admin/team");
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<{ name: string; password: string } | null>(null);
  const owner = actor?.role === "owner";
  const act = async (path: string, done: string, name?: string) => {
    try {
      const r = await api<Any>(path, { method: "POST" });
      if (r.temporaryPassword) setSecret({ name: name ?? "", password: r.temporaryPassword });
      toast(done);
      reload();
    } catch (e) {
      toast(ERR[errorCode(e)] ?? "Action impossible.", "error");
    }
  };
  return (
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <Card title="Membres" padded={false} actions={owner && <button type="button" className="cc-btn cc-btn-primary" onClick={() => setAdding(true)}>Ajouter un membre</button>}>
        <table className="cc-table">
          <thead><tr><th>Personne</th><th>Rôle</th><th>Dernière connexion</th><th>État</th>{owner && <th />}</tr></thead>
          <tbody>
            {data?.users.map((u: Any) => (
              <tr key={u.id}>
                <td><span className="flex items-center gap-2"><Avatar name={u.name} /><span><strong>{u.name}</strong><span className="block text-xs text-ink-soft">{u.email}</span></span></span></td>
                <td>{u.role === "owner" ? "Propriétaire" : "Membre"}</td>
                <td>{u.lastLoginAt ? ago(u.lastLoginAt) : "jamais"}</td>
                <td>{u.disabledAt ? <Pill tone="bad">Suspendu</Pill> : <Pill tone="ok">Actif</Pill>}</td>
                {owner && (
                  <td className="whitespace-nowrap text-right">
                    <button type="button" className="cc-btn cc-btn-sm" onClick={() => act(`/api/admin/team/${u.id}/reset-password`, "Nouveau mot de passe provisoire créé.", u.name)}>Réinitialiser le mot de passe</button>{" "}
                    {u.id !== actor?.id && (u.disabledAt
                      ? <button type="button" className="cc-btn cc-btn-sm" onClick={() => act(`/api/admin/team/${u.id}/enable`, "Accès rétabli.")}>Rétablir</button>
                      : <button type="button" className="cc-btn cc-btn-sm cc-btn-danger" onClick={() => act(`/api/admin/team/${u.id}/disable`, "Accès suspendu.")}>Suspendre</button>)}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {data?.users.length === 0 && <p className="p-5 text-ink-soft">Aucun compte : connectez-vous avec le mot de passe d&apos;installation pour créer le compte propriétaire.</p>}
      </Card>
      <div className="space-y-5">
        <Card title="Comment ça marche">
          <ul className="list-disc space-y-1.5 pl-5 text-[0.88rem]">
            <li>Chacun a son compte : toutes les actions sont signées dans le journal.</li>
            <li>Le propriétaire ajoute un membre ; un <strong>mot de passe provisoire</strong> s&apos;affiche une seule fois, à transmettre en main propre. Le membre le change ensuite dans « Mon compte ».</li>
            <li>Commentaires, notes et validations des recettes sont partagés en temps réel.</li>
            <li>L&apos;accès à distance reste fermé tant que vous ne l&apos;activez pas (Paramètres).</li>
          </ul>
        </Card>
        {owner && data?.sessions?.length > 0 && (
          <Card title="Sessions ouvertes" padded={false}>
            <ul className="divide-y divide-ink/5">
              {data.sessions.map((s: Any) => (
                <li key={s.id} className="px-5 py-2.5 text-[0.85rem]"><strong>{s.userName}</strong> · depuis {when(s.createdAt)}<span className="block truncate text-xs text-ink-soft">{s.userAgent}</span></li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <AddMember open={adding} onClose={() => setAdding(false)} onCreated={(name, password) => { setAdding(false); setSecret({ name, password }); reload(); }} />
      <Modal open={!!secret} onClose={() => setSecret(null)} title="Mot de passe provisoire">
        <Notice tone="warn">Il ne sera plus jamais affiché. Transmettez-le à {secret?.name} en main propre (pas par e-mail en clair), puis demandez-lui de le changer dans « Mon compte ».</Notice>
        <p className="mt-4 select-all rounded-xl bg-cream px-4 py-3 text-center font-mono text-lg font-bold tracking-wide">{secret?.password}</p>
      </Modal>
    </div>
  );
}

function AddMember({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (name: string, password: string) => void }) {
  const [form, setForm] = useState({ name: "", email: "", role: "member" });
  const [error, setError] = useState("");
  return (
    <Modal open={open} onClose={onClose} title="Ajouter un membre">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          const r = await api<Any>("/api/admin/team", { body: form });
          setForm({ name: "", email: "", role: "member" });
          onCreated(r.user.name, r.temporaryPassword);
        } catch (err) {
          setError(ERR[errorCode(err)] ?? "Création impossible.");
        }
      }}>
        <Field label="Prénom et nom"><input className="cc-input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="E-mail (identifiant de connexion)"><input className="cc-input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Rôle" hint="Le propriétaire gère l'équipe et l'accès à distance. Un membre peut tout le reste.">
          <select className="cc-input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="member">Membre</option><option value="owner">Propriétaire</option>
          </select>
        </Field>
        {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
        <button type="submit" className="cc-btn cc-btn-primary">Créer le compte</button>
      </form>
    </Modal>
  );
}

function MyAccount() {
  const actor = useActor();
  const toast = useToast();
  const [form, setForm] = useState({ current: "", next: "" });
  if (!actor?.id) return <Notice>Vous êtes connecté avec le mot de passe d&apos;installation. Créez des comptes individuels dans « Membres ».</Notice>;
  return (
    <Card title="Changer mon mot de passe" className="max-w-lg">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api("/api/admin/me/password", { body: form });
          setForm({ current: "", next: "" });
          toast("Mot de passe modifié.");
        } catch (err) {
          toast(ERR[errorCode(err)] ?? "Modification impossible.", "error");
        }
      }}>
        <p className="text-ink-soft">Connecté en tant que <strong className="text-ink">{actor.name}</strong> ({actor.email}).</p>
        <Field label="Mot de passe actuel"><input className="cc-input" type="password" autoComplete="current-password" required value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} /></Field>
        <Field label="Nouveau mot de passe" hint="12 caractères minimum."><input className="cc-input" type="password" autoComplete="new-password" minLength={12} required value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} /></Field>
        <button type="submit" className="cc-btn cc-btn-primary">Enregistrer</button>
      </form>
    </Card>
  );
}
