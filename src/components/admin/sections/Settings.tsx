"use client";

/** Paramètres : tarifs, simulation, garde-fous, accès. */
import { useState } from "react";
import { api } from "@/lib/api";
import { Card, Notice, useActor, useLoad, type Any } from "../ui";

const small = "btn !min-h-10 !px-4 !py-1.5 !text-sm";
function Title({ children }: { children: React.ReactNode }) {
  return <h1 className="mb-5 font-display text-[1.75rem] font-semibold">{children}</h1>;
}

export function SettingsSection() {
  return (
    <>
      <PricingAndSimulation />
      <div className="mt-6 grid gap-5 lg:grid-cols-2"><Access /></div>
    </>
  );
}

function Access() {
  const { data } = useLoad<Any>("/api/admin/me");
  const actor = useActor();
  const remote = data?.remote;
  return (
    <Card title="Accès à distance">
      {remote?.enabled ? (
        <Notice tone="warn">L&apos;accès à distance est <strong>activé</strong>{remote.allowedHosts.length ? <> pour : {remote.allowedHosts.join(", ")}</> : " pour toutes les adresses"}. Chaque personne doit tout de même se connecter avec son compte.</Notice>
      ) : (
        <Notice tone="ok">L&apos;administration n&apos;est accessible que depuis cet ordinateur. Le lien de partage public du site ne donne pas accès à /admin.</Notice>
      )}
      <p className="mt-3 text-ink-soft">Pour permettre à un collègue de se connecter depuis chez lui, voir <code>docs/WORKSPACE.md</code> (« Accès à distance ») : tunnel avec contrôle d&apos;accès, puis <code>ADMIN_REMOTE_ACCESS=true</code> et <code>ADMIN_ALLOWED_HOSTS</code>. {actor?.role !== "owner" && "Réservé au propriétaire."} Rien n&apos;est activé sans votre validation.</p>
    </Card>
  );
}

// ───────────────────────── Prix & simulation ─────────────────────────
function PricingAndSimulation() {
  const { data, setData } = useLoad<Any>("/api/admin/settings");
  const { data: tpl } = useLoad<Any>("/api/admin/templates");
  const [msg, setMsg] = useState("");
  const [testSlug, setTestSlug] = useState("roi-des-pistes");
  if (!data) return <p>Chargement…</p>;
  const { pricing, mock, limits } = data;
  const patch = (key: "pricing" | "mock" | "limits", value: Any) => setData({ ...data, [key]: { ...data[key], ...value } });
  const save = async (payload: Any, text: string) => {
    setData(await api("/api/admin/settings", { method: "PUT", body: payload }));
    setMsg(text);
    setTimeout(() => setMsg(""), 3000);
  };
  const f = "field !min-h-11 !py-2 !text-[0.95rem]";
  const num = (label: string, value: number, onChange: (n: number) => void, hint?: string, step = 1) => (
    <label className="block">
      <span className="font-bold">{label}</span>
      {hint && <span className="block text-sm text-ink-soft">{hint}</span>}
      <input type="number" step={step} min={0} className={`${f} mt-1.5`} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
  return (
    <>
      <Title>Paramètres</Title>
      {msg && <p role="status" className="mb-4 rounded-xl bg-[#dff1e6] px-4 py-3 font-semibold text-success">{msg}</p>}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-2xl bg-white p-6 shadow-[var(--shadow-soft)]">
          <h2 className="text-[1.2rem] font-semibold">Tarifs</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {num("Film (en €)", pricing.videoCents / 100, (n) => patch("pricing", { videoCents: Math.round(n * 100) }), undefined, 0.1)}
            {num("Option 4K (en €)", pricing.upgrade4kCents / 100, (n) => patch("pricing", { upgrade4kCents: Math.round(n * 100) }), undefined, 0.1)}
            <label className="block">
              <span className="font-bold">Devise</span>
              <input className={`${f} mt-1.5`} value={pricing.currency} maxLength={3} onChange={(e) => patch("pricing", { currency: e.target.value.toUpperCase() })} />
            </label>
          </div>
          <label className="flex min-h-10 items-center gap-2">
            <input type="checkbox" className="h-5 w-5" checked={pricing.isTestPricing} onChange={(e) => patch("pricing", { isTestPricing: e.target.checked })} />
            Afficher la mention « prix de test » sur le site
          </label>
          <button type="button" className={`${small} btn-primary`} onClick={() => save({ pricing }, "Tarifs enregistrés.")}>Enregistrer les tarifs</button>
        </section>

        <section className="space-y-4 rounded-2xl bg-white p-6 shadow-[var(--shadow-soft)]">
          <h2 className="text-[1.2rem] font-semibold">Simulation de génération</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {num("Durée d'un aperçu (secondes)", mock.imageLatencyMs / 1000, (n) => patch("mock", { imageLatencyMs: Math.round(n * 1000) }))}
            {num("Durée d'un film (secondes)", mock.videoLatencyMs / 1000, (n) => patch("mock", { videoLatencyMs: Math.round(n * 1000) }))}
            {num("Taux d'échec aléatoire (%)", Math.round(mock.failureRate * 100), (n) => patch("mock", { failureRate: Math.min(100, Math.max(0, n)) / 100 }))}
          </div>
          <fieldset>
            <legend className="font-bold">Forcer l&apos;échec de la prochaine génération</legend>
            <p className="text-sm text-ink-soft">Se désactive automatiquement après un échec. Pratique pour tester l&apos;écran « Réessayer ».</p>
            {([["preview_image", "Prochain aperçu"], ["video", "Prochain film"]] as const).map(([k, label]) => (
              <label key={k} className="mt-1 flex min-h-10 items-center gap-2">
                <input type="checkbox" className="h-5 w-5" checked={mock.forceNextFailure[k]} onChange={(e) => patch("mock", { forceNextFailure: { ...mock.forceNextFailure, [k]: e.target.checked } })} />
                {label}
              </label>
            ))}
          </fieldset>
          <button type="button" className={`${small} btn-primary`} onClick={() => save({ mock }, "Réglages de simulation enregistrés.")}>Enregistrer la simulation</button>

          <div className="border-t border-ink/10 pt-4">
            <h3 className="font-bold">Lancer une génération de test</h3>
            <p className="text-sm text-ink-soft">Crée un job sans commande, visible dans l&apos;onglet « Générations ».</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <select className={`${f} !w-auto`} value={testSlug} onChange={(e) => setTestSlug(e.target.value)} aria-label="Aventure du test">
                {tpl?.templates.map((t: Any) => <option key={t.id} value={t.slug}>{t.translations.fr?.title}</option>)}
              </select>
              {([["preview_image", "Tester un aperçu"], ["video", "Tester un film"]] as const).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  className={`${small} btn-ghost`}
                  onClick={async () => {
                    await api("/api/admin/jobs/test", { body: { kind, templateSlug: testSlug } });
                    setMsg("Job de test lancé : voir l'onglet « Générations ».");
                    setData((await api<Any>("/api/admin/settings")));
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl bg-white p-6 shadow-[var(--shadow-soft)] lg:col-span-2">
          <h2 className="text-[1.2rem] font-semibold">Garde-fous</h2>
          <p className="text-sm text-ink-soft">Valeurs par défaut provisoires, à ajuster avant l&apos;ouverture. « Par adresse » : par adresse réseau du visiteur. « Par appareil » : par navigateur.</p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {num("Aperçus gratuits par appareil et par jour", limits.previewsPerDeviceDay, (n) => patch("limits", { previewsPerDeviceDay: n }))}
            {num("Aperçus gratuits par adresse et par jour", limits.previewsPerAddressDay, (n) => patch("limits", { previewsPerAddressDay: n }))}
            {num("Essais de génération au maximum", limits.maxGenerationAttempts, (n) => patch("limits", { maxGenerationAttempts: n }), "Premier essai compris. Au-delà, la commande passe « À traiter ».")}
            {num("Créations commencées par adresse et par heure", limits.ordersPerHour, (n) => patch("limits", { ordersPerHour: n }))}
            {num("Photos envoyées par adresse et par heure", limits.uploadsPerHour, (n) => patch("limits", { uploadsPerHour: n }))}
            {num("Conservation des créations non payées (jours)", limits.unpaidRetentionDays, (n) => patch("limits", { unpaidRetentionDays: n }), "Passé ce délai sans activité, la création et ses photos sont supprimées.")}
            {num("Compteur d'animaux : affiché à partir de", limits.counterMinAnimals, (n) => patch("limits", { counterMinAnimals: n }), "En dessous de ce nombre, le compteur reste masqué sur l'accueil.")}
          </div>
          <p className="rounded-xl bg-cream px-4 py-3 text-sm">
            <strong>Compteur d&apos;animaux réel : {data.animalCount}</strong>
            {data.animalCount >= limits.counterMinAnimals ? " — affiché sur l'accueil." : " — masqué pour l'instant."} Il compte les animaux ayant reçu un aperçu issu d&apos;une vraie
            génération ; les simulations ne comptent pas, et il ne peut pas être modifié à la main.
          </p>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={`${small} btn-primary`} onClick={() => save({ limits }, "Garde-fous enregistrés.")}>Enregistrer les garde-fous</button>
            <button
              type="button"
              className={`${small} btn-ghost`}
              onClick={async () => {
                await api("/api/admin/maintenance/reset-limits", { method: "POST" });
                setMsg("Compteurs remis à zéro.");
              }}
            >
              Remettre les compteurs à zéro
            </button>
            <button
              type="button"
              className={`${small} btn-ghost`}
              onClick={async () => {
                const r = await api<{ removed: number }>("/api/admin/maintenance/purge", { method: "POST" });
                setMsg(`Ménage effectué : ${r.removed} création(s) non payée(s) supprimée(s).`);
              }}
            >
              Lancer le ménage maintenant
            </button>
          </div>
        </section>
      </div>
    </>
  );
}

