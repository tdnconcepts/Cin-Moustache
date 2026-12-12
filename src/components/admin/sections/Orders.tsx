"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Activity, Card, Comments, euro, PageHeader, Pill, Status, STATUS, Table, Tabs, useLoad, useNav, useToast, when, type Any } from "../ui";

export const KIND: Record<string, string> = { preview_image: "Aperçu (image)", video: "Film (vidéo)" };

/** Commandes : liste filtrable, fiche détaillée (photos, générations, paiements, e-mails, commentaires), boîte d'envoi. */
export function Orders() {
  const nav = useNav();
  if (nav.params.order) return <OrderDetail id={nav.params.order} back={() => nav.set({ order: null })} />;
  const tab = (nav.params.tab as "list" | "emails") ?? "list";
  return (
    <>
      <PageHeader title="Commandes" subtitle="Toutes les créations des clients, de l'aperçu gratuit au film livré." />
      <Tabs tabs={[["list", "Commandes"], ["emails", "Boîte d'envoi (e-mails)"]] as const} value={tab} onChange={(t) => nav.set({ tab: t === "list" ? null : t })} />
      {tab === "list" ? <OrderList open={(id) => nav.set({ order: id })} /> : <Emails />}
    </>
  );
}

function OrderList({ open }: { open: (id: string) => void }) {
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const { data } = useLoad<Any>(`/api/admin/orders${status ? `?status=${status}` : ""}`, 5000);
  const rows = (data?.orders ?? []).filter((o: Any) => !q || `${o.ref} ${o.email ?? ""} ${o.templateTitle ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="cc-input !w-64" placeholder="Rechercher (référence, e-mail, aventure)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher une commande" />
        <label className="flex items-center gap-2 font-bold">
          État
          <select className="cc-input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Tous (hors brouillons vides)</option>
            {["draft", "preview_pending", "preview_failed", "preview_ready", "video_pending", "video_failed", "video_ready"].map((s) => (
              <option key={s} value={s}>{STATUS[s][0]}</option>
            ))}
          </select>
        </label>
        <span className="text-sm text-ink-soft">{rows.length} commande(s)</span>
      </div>
      <Table head={["Référence", "Date", "État", "Aventure", "Animaux", "E-mail", "Payé", "Coût"]} empty={data && rows.length === 0}>
        {rows.map((o: Any) => (
          <tr key={o.id} className="cursor-pointer" onClick={() => open(o.id)}>
            <td><button type="button" className="font-bold underline">{o.ref}</button></td>
            <td>{when(o.createdAt)}</td>
            <td><Status value={o.status} />{o.needsAttention && <span className="ml-1.5"><Pill tone="bad">À traiter</Pill></span>}</td>
            <td>{o.templateTitle ?? "—"}</td>
            <td className="tabular-nums">{o.animals}</td>
            <td>{o.email ?? "—"}</td>
            <td className="tabular-nums">{o.paidCents ? euro(o.paidCents) : "—"}{o.upgrade4k ? " · 4K" : ""}</td>
            <td className="tabular-nums">{euro(o.costCents)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function OrderDetail({ id, back }: { id: string; back: () => void }) {
  const { data, setData } = useLoad<Any>(`/api/admin/orders/${id}`, 4000);
  const toast = useToast();
  if (!data) return <p>Chargement…</p>;
  const { order, template, animals, jobs, payments, emails } = data;
  const canRetry = order.status === "preview_failed" || order.status === "video_failed";
  return (
    <>
      <PageHeader
        back={{ label: "Toutes les commandes", onClick: back }}
        title={<>{order.ref} <Status value={order.status} /></>}
        subtitle={template?.title ?? "Aventure non choisie"}
        actions={canRetry && (
          <button type="button" className="cc-btn cc-btn-primary" onClick={async () => {
            try {
              setData(await api(`/api/admin/orders/${id}/retry`, { method: "POST" }));
              toast("Génération relancée.");
            } catch {
              toast("Relance impossible.", "error");
            }
          }}>Relancer la génération</button>
        )}
      />
      <div className="grid gap-5 xl:grid-cols-[1fr_1.4fr]">
        <div className="space-y-5">
          <Card title="Détails">
            <dl className="grid grid-cols-[8.5rem_1fr] gap-y-1.5">
              <dt className="text-ink-soft">Créée le</dt><dd>{when(order.createdAt)}</dd>
              <dt className="text-ink-soft">Payée le</dt><dd>{when(order.paidAt)}</dd>
              <dt className="text-ink-soft">E-mail</dt><dd>{order.email ?? "—"}</dd>
              <dt className="text-ink-soft">Options</dt><dd>{order.upgrade4k ? "4K" : "1080p"} · {order.watermark ? "avec filigrane" : "sans filigrane"}</dd>
              {order.customPrompt && (<><dt className="text-ink-soft">Idée du client</dt><dd className="whitespace-pre-line">{order.customPrompt}</dd></>)}
            </dl>
          </Card>
          <Card title="Animaux et photos de référence">
            {animals.map((a: Any) => (
              <div key={a.id} className="mb-3 last:mb-0">
                <p className="font-semibold">{a.name || "Sans prénom"} <span className="text-ink-soft">({a.species})</span></p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {a.photos.map((p: Any) => <img key={p.id} src={p.url} alt="" className="h-20 w-20 rounded-xl object-cover" />)}
                  {a.photos.length === 0 && <span className="text-sm text-ink-soft">Photos supprimées ou absentes.</span>}
                </div>
              </div>
            ))}
          </Card>
          <Card title="Commentaires de l'équipe"><Comments type="order" id={id} compact /></Card>
        </div>
        <div className="space-y-5">
          <Card title="Générations" padded={false}><JobTable jobs={jobs} bare /></Card>
          <Card title="Paiements" padded={false}>
            <table className="cc-table">
              <thead><tr><th>Date</th><th>Moyen</th><th>Montant</th><th>État</th><th>Fournisseur</th></tr></thead>
              <tbody>
                {payments.map((p: Any) => (
                  <tr key={p.id}>
                    <td>{when(p.createdAt)}</td><td>{p.method}</td><td className="tabular-nums">{euro(p.amountCents, p.currency)}</td>
                    <td><Status value={p.status} /></td><td>{p.provider}{p.isTest ? " (fictif)" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {payments.length === 0 && <p className="p-4 text-sm text-ink-soft">Aucun paiement.</p>}
          </Card>
          <Card title="E-mails" padded={false}>
            <table className="cc-table">
              <thead><tr><th>Date</th><th>Type</th><th>Objet</th></tr></thead>
              <tbody>{emails.map((m: Any) => <tr key={m.id}><td>{when(m.createdAt)}</td><td>{m.kind}</td><td>{m.subject}</td></tr>)}</tbody>
            </table>
            {emails.length === 0 && <p className="p-4 text-sm text-ink-soft">Aucun e-mail.</p>}
          </Card>
          <Card title="Historique"><Activity type="order" id={id} /></Card>
        </div>
      </div>
    </>
  );
}

/** Tableau des générations (partagé avec la section Production). */
export function JobTable({ jobs, openOrder, bare }: { jobs: Any[]; openOrder?: (id: string) => void; bare?: boolean }) {
  const table = (
    <table className="cc-table min-w-[40rem]">
      <thead><tr><th>Date</th><th>Type</th>{openOrder && <th>Commande</th>}<th>État</th><th>Essai</th><th>Coût estimé / réel</th><th>Fournisseur</th><th>Résultat</th></tr></thead>
      <tbody>
        {jobs.map((j) => (
          <tr key={j.id}>
            <td>{when(j.createdAt)}</td>
            <td>{KIND[j.kind] ?? j.kind}</td>
            {openOrder && <td>{j.orderId ? <button type="button" className="font-bold underline" onClick={() => openOrder(j.orderId)}>{j.orderRef}</button> : "Test"}</td>}
            <td>
              <Status value={j.status} />
              {j.status === "processing" && <span className="ml-2 tabular-nums">{Math.round(j.progress * 100)} %</span>}
              {j.errorCode && <span className="block text-xs text-danger">{j.errorCode}</span>}
            </td>
            <td className="tabular-nums">{j.attempt}</td>
            <td className="tabular-nums">{euro(j.estimatedCostCents)} / {euro(j.actualCostCents)}</td>
            <td>{j.provider}{j.simulated ? " (simulé)" : ""}</td>
            <td>{j.resultUrl ? <a className="font-bold underline" href={j.resultUrl} target="_blank" rel="noreferrer">Ouvrir</a> : "—"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  if (bare) return <div className="overflow-x-auto">{table}{jobs.length === 0 && <p className="p-4 text-sm text-ink-soft">Aucune génération.</p>}</div>;
  return <div className="cc-card overflow-x-auto">{table}{jobs.length === 0 && <p className="p-6 text-center text-ink-soft">Rien à afficher pour le moment.</p>}</div>;
}

function Emails() {
  const { data } = useLoad<Any>("/api/admin/emails", 5000);
  return (
    <>
      <p className="mb-4 text-ink-soft">Avec le fournisseur « mock », rien n&apos;est réellement expédié : les messages sont seulement enregistrés ici.</p>
      <ul className="space-y-3">
        {data?.emails.map((m: Any) => (
          <li key={m.id} className="cc-card p-4">
            <p className="text-xs text-ink-soft">{when(m.createdAt)} · {m.orderRef ?? "—"} · à {m.toEmail} · via {m.provider}</p>
            <p className="mt-1 font-bold">{m.subject}</p>
            <p className="mt-2 whitespace-pre-line break-words text-ink-soft">{m.body}</p>
          </li>
        ))}
        {data?.emails.length === 0 && <li className="text-ink-soft">Aucun e-mail pour le moment.</li>}
      </ul>
    </>
  );
}
