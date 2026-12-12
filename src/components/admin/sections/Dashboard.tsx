"use client";

import { Activity, Card, euro, Notice, PageHeader, pct, Stat, Status, useActor, useLoad, useNav, when, type Any } from "../ui";
import { KIND } from "./Orders";

/** Tableau de bord général : activité commerciale, production, alertes, dernières actions de l'équipe. */
export function Dashboard() {
  const { data } = useLoad<Any>("/api/admin/overview", 5000);
  const actor = useActor();
  const nav = useNav();
  if (!data) return <p>Chargement…</p>;
  const s = data.stats;
  const simulated = s.modes.generation === "mock" || s.modes.generation.includes("sim");
  const hour = new Date().getHours();
  return (
    <>
      <PageHeader
        title={`${hour < 18 ? "Bonjour" : "Bonsoir"} ${actor?.name.split(" ")[0] ?? ""}`}
        subtitle="Vue d'ensemble de MyPetMovie : commandes, production, coûts et activité de l'équipe."
        actions={<>
          <button type="button" className="cc-btn" onClick={() => nav.go("lab")}>Ouvrir le laboratoire</button>
          <button type="button" className="cc-btn cc-btn-primary" onClick={() => nav.go("studio")}>Studio d&apos;aventures</button>
        </>}
      />
      <div className="mb-5">
        <Notice tone={simulated ? "info" : "warn"}>
          <strong>Fournisseurs actifs</strong> — aperçu : <code>{s.modes.generation}</code> · film : <code>{s.modes.videoGeneration}</code>{s.modes.videoGeneration !== "mock" && (s.modes.paidScope === "all" ? " (toutes les commandes)" : " (commandes payées depuis ce PC)")} · paiement : <code>{s.modes.payment}</code> · e-mail : <code>{s.modes.email}</code>.
          {simulated ? " Tout est simulé : aucune dépense, aucun encaissement, aucun e-mail réel. Les coûts affichés sont fictifs." : ""}
          {" "}Verrou anti-dépense : {s.modes.allowPaidGeneration ? "ouvert" : "fermé"}.
        </Notice>
      </div>
      <h2 className="sr-only">Indicateurs</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Commandes" value={s.orders.total - s.orders.drafts} note={`${s.orders.drafts} brouillon(s) · ${s.orders.inProgress} en cours`} />
        <Stat label="Aperçus livrés" value={s.orders.previews} note={s.conversion == null ? "Conversion : —" : `Conversion en achat : ${pct(s.conversion)}`} />
        <Stat label="Films livrés" value={s.orders.delivered} note={`${s.orders.paid} payé(s)`} />
        <Stat label="Encaissé" value={euro(s.revenue.cents)} note={s.revenue.testCents ? `dont ${euro(s.revenue.testCents)} fictifs (simulation)` : "Paiements réels uniquement"} />
        <Stat label="Coût de génération" value={euro(s.jobs.actualCostCents)} note={`Estimé : ${euro(s.jobs.estimatedCostCents)}${simulated ? " · fictif" : ""}`} />
        <Stat label="Générations" value={s.jobs.total} note={`${s.jobs.active} en cours`} />
        <Stat label="Taux d'échec" value={`${(s.jobs.failureRate * 100).toFixed(1)} %`} note={`${s.jobs.failed} échec(s)`} tone={s.jobs.failureRate > 0.1 ? "bad" : undefined} />
        <Stat label="Durée moyenne d'un film" value={s.jobs.avgVideoMs ? `${(s.jobs.avgVideoMs / 1000).toFixed(0)} s` : "—"} />
      </div>
      <div className="mt-6 grid gap-5 xl:grid-cols-3">
        <Card title="Derniers échecs de génération" className="xl:col-span-2" padded={false}
          actions={<button type="button" className="cc-btn cc-btn-sm" onClick={() => nav.go("production")}>Voir la production</button>}>
          <table className="cc-table">
            <thead><tr><th>Date</th><th>Type</th><th>Commande</th><th>Erreur</th></tr></thead>
            <tbody>
              {data.failures.map((j: Any) => (
                <tr key={j.id}>
                  <td>{when(j.createdAt)}</td><td>{KIND[j.kind] ?? j.kind}</td>
                  <td>{j.orderId ? <button type="button" className="font-bold underline" onClick={() => nav.go("orders", { order: j.orderId })}>{j.orderRef}</button> : "Test"}</td>
                  <td><Status value="failed" /> <span className="text-xs text-danger">{j.errorCode}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.failures.length === 0 && <p className="p-5 text-sm text-ink-soft">Aucun échec récent.</p>}
        </Card>
        <Card title="Activité de l'équipe" actions={<button type="button" className="cc-btn cc-btn-sm" onClick={() => nav.go("team", { tab: "journal" })}>Tout le journal</button>}>
          <Activity limit={12} />
        </Card>
        <Card title="Aventures les plus choisies" padded={false}>
          <table className="cc-table">
            <thead><tr><th>Aventure</th><th>Commandes</th></tr></thead>
            <tbody>{s.topTemplates.map((t: Any) => <tr key={t.title}><td>{t.title}</td><td className="tabular-nums">{t.n}</td></tr>)}</tbody>
          </table>
          {s.topTemplates.length === 0 && <p className="p-5 text-sm text-ink-soft">Pas encore de commande.</p>}
        </Card>
      </div>
    </>
  );
}
