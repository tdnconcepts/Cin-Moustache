"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "../Icon";
import { useI18n } from "../I18nProvider";
import { Logo } from "../Logo";
import { FlowShell } from "./FlowShell";
import { petNames, useOrder } from "./useOrder";
import { api, ApiError, DRAFT_KEY } from "@/lib/api";
import { formatPrice } from "@/i18n";
import type { JobView, OrderView, PaymentMethod } from "@/lib/types";

type Res = { order: OrderView };

/**
 * Page d'une commande : un seul écran qui s'adapte à l'état de la commande.
 * C'est aussi la page ouverte par le lien sécurisé reçu par e-mail.
 */
export function OrderExperience() {
  const { t } = useI18n();
  const { token, base, order, setOrder, missing } = useOrder();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [erased, setErased] = useState(false);

  const run = async (fn: () => Promise<Res>) => {
    setBusy(true);
    setError(null);
    try {
      setOrder((await fn()).order);
    } catch (e) {
      setError(t(`errors.${e instanceof ApiError ? e.code : "unexpected"}`));
    } finally {
      setBusy(false);
    }
  };

  if (erased) {
    return (
      <Centered>
        <h1 className="text-[2rem] font-semibold md:text-[2.6rem]">{t("order.erase.doneTitle")}</h1>
        <p role="status" className="mt-4 text-[1.1rem] text-ink-soft">{t("order.erase.doneText")}</p>
        <Link href="/" className="btn btn-primary mt-8">{t("order.erase.doneCta")}</Link>
      </Centered>
    );
  }
  if (missing) {
    return (
      <Centered>
        <h1 className="text-[2rem] font-semibold md:text-[2.6rem]">{t("order.notFound.title")}</h1>
        <p className="mt-4 text-[1.1rem] text-ink-soft">{t("order.notFound.text")}</p>
        <Link href="/creer" className="btn btn-primary mt-8">{t("order.notFound.cta")}</Link>
      </Centered>
    );
  }
  if (!order) {
    return (
      <Centered>
        <p role="status" className="text-lg font-semibold text-ink-soft">{t("common.loading")}</p>
      </Centered>
    );
  }

  const names = petNames(order, t("create.animals.unnamed"));
  const erase = (dark = false) => (
    <Erase
      order={order}
      base={base}
      dark={dark}
      onErased={(next) => {
        if (next) return setOrder(next);
        // La création n'existe plus : on oublie aussi le brouillon mémorisé dans ce navigateur.
        if (localStorage.getItem(DRAFT_KEY) === token) localStorage.removeItem(DRAFT_KEY);
        setErased(true);
      }}
    />
  );
  const alert = error && (
    <p role="alert" className="mx-auto mt-6 flex max-w-xl items-start gap-2 rounded-2xl bg-[#fbe4e1] px-4 py-3 text-left font-semibold text-danger">
      <Icon name="alert" size={20} className="mt-0.5 flex-none" /> {error}
    </p>
  );

  switch (order.status) {
    case "draft":
      return (
        <Centered>
          <h1 className="text-[2rem] font-semibold md:text-[2.6rem]">{t("order.draft.title")}</h1>
          <p className="mt-4 text-[1.1rem] text-ink-soft">{t("order.draft.text")}</p>
          <Link href="/creer" className="btn btn-primary mt-8">{t("order.draft.cta")}</Link>
          {erase()}
        </Centered>
      );

    case "preview_pending":
      return (
        <FlowShell step={3}>
          <Generating order={order} job={order.preview} kind="previewPending" names={names} />
        </FlowShell>
      );

    case "preview_failed":
      return (
        <FlowShell step={3}>
          <Failed title={t("order.previewFailed.title")} text={t("order.previewFailed.text")} cta={t("order.previewFailed.cta")} busy={busy} onRetry={() => run(() => api<Res>(`${base}/retry`, { method: "POST" }))} limit={order.canRetry ? undefined : t("order.previewFailed.limit")}>
            {!order.canRetry && <Link href="/creer" className="btn btn-primary btn-lg mt-8">{t("order.previewFailed.limitCta")}</Link>}
          </Failed>
          {alert}
          <div className="pb-12 text-center">{erase()}</div>
        </FlowShell>
      );

    case "preview_ready":
      return (
        <FlowShell
          step={3}
          footer={
            <div className="flex w-full flex-col items-center gap-2 sm:flex-row sm:justify-between sm:gap-4">
              <p className="flex items-center gap-2 text-[0.95rem] font-semibold">
                <span className="hidden sm:inline">{t("order.previewReady.barLabel")}</span>
                {order.pricing.isTestPricing && <SimTag label={t("common.testPrice")} />}
              </p>
              <Link href={`/commande/${token}/paiement`} className="btn btn-primary w-full sm:w-auto">
                {t("order.previewReady.ctaPrice", { price: formatPrice(order.pricing.videoCents, order.pricing.currency) })} <Icon name="arrow" />
              </Link>
            </div>
          }
        >
          <PreviewReady order={order} names={names} erase={erase()} />
        </FlowShell>
      );

    case "video_pending":
      return (
        <Stage>
          <Generating order={order} job={order.video} kind="videoPending" names={names} dark />
          <div className="container-page pb-16">
            <div className="mx-auto max-w-xl rounded-[1.75rem] bg-night-soft p-6 text-cream">
              <h2 className="flex items-center gap-2 text-[1.3rem] font-semibold">
                <Icon name="mail" className="text-apricot" /> {t("order.videoPending.closeTitle")}
              </h2>
              <p className="mt-2 text-cream/80">{t("order.videoPending.closeText", { email: order.email ?? "" })}</p>
              <p className="mt-2 text-sm text-cream/60">{t("order.videoPending.eta")}</p>
            </div>
            <SimInbox base={base} order={order} dark />
          </div>
        </Stage>
      );

    case "video_failed":
      return (
        <Stage>
          <div className="text-cream">
            <Failed dark title={t(order.canRetry ? "order.videoFailed.title" : "order.videoFailed.limitTitle")} text={t("order.videoFailed.text")} cta={t("order.videoFailed.cta")} busy={busy} onRetry={() => run(() => api<Res>(`${base}/retry`, { method: "POST" }))} limit={order.canRetry ? undefined : t("order.videoFailed.limit")} />
            {alert}
          </div>
        </Stage>
      );

    case "video_ready":
      return <VideoReady order={order} base={base} names={names} busy={busy} run={run} alert={alert} erase={erase(true)} />;
  }
}

function Centered({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="container-page flex h-16 items-center">
        <Logo label={t("nav.home")} />
      </header>
      <main id="contenu" className="container-page flex flex-1 flex-col items-center justify-center pb-24 text-center">
        <div className="max-w-xl">{children}</div>
      </main>
    </div>
  );
}

/** Décor « salle de cinéma » pour le tournage et l'avant-première. */
function Stage({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col bg-night">
      <header className="container-page flex h-16 items-center">
        <Logo label={t("nav.home")} light />
      </header>
      <main id="contenu" className="flex-1">{children}</main>
    </div>
  );
}

function SimTag({ label }: { label?: string }) {
  const { t } = useI18n();
  return <span className="tag-sim">{label ?? t("common.simulation")}</span>;
}

function Generating({ order, job, kind, names, dark = false }: { order: OrderView; job: JobView | null; kind: "previewPending" | "videoPending"; names: string; dark?: boolean }) {
  const { t, list } = useI18n();
  const messages = list<string[]>(`order.${kind}.messages`);
  const progress = Math.round((job?.progress ?? 0) * 100);
  const queued = !job || job.status === "queued";
  // Le message suit l'avancement réel plutôt qu'un minuteur : il raconte ce qui se passe.
  const message = messages[Math.min(messages.length - 1, Math.floor((progress / 100) * messages.length))];
  const photos = order.animals.flatMap((a) => a.photos.slice(0, 1));

  return (
    <div className={`container-page py-10 text-center md:py-16 ${dark ? "text-cream" : ""}`}>
      <div className="relative mx-auto w-44 md:w-52">
        <div className="poster">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {order.template?.posterUrl && <img src={order.template.posterUrl} alt="" className="scale-110 opacity-50 blur-[3px]" />}
          <div className="absolute inset-0 flex items-center justify-center bg-night/45">
            {/* Bobine de film qui tourne */}
            <svg viewBox="0 0 100 100" className="h-24 w-24 animate-reel text-cream" aria-hidden="true">
              <circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" strokeWidth="6" />
              <circle cx="50" cy="50" r="7" fill="currentColor" />
              {[0, 72, 144, 216, 288].map((a) => (
                <circle key={a} cx={50 + 25 * Math.cos((a * Math.PI) / 180)} cy={50 + 25 * Math.sin((a * Math.PI) / 180)} r="9.500" fill="currentColor" opacity="0.85" />
              ))}
            </svg>
          </div>
        </div>
        <div className="absolute -bottom-4 left-1/2 flex -translate-x-1/2 -space-x-3">
          {photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.id} src={p.url} alt="" className={`h-14 w-14 rounded-full object-cover ring-4 ${dark ? "ring-night" : "ring-cream"}`} />
          ))}
        </div>
      </div>

      <h1 className="mt-12 text-[2.1rem] font-semibold md:text-[2.8rem]">{t(`order.${kind}.title`)}</h1>
      <p className={`mx-auto mt-3 max-w-lg text-[1.1rem] ${dark ? "text-cream/75" : "text-ink-soft"}`}>{t(`order.${kind}.lead`, { names })}</p>

      <div className="mx-auto mt-8 max-w-md">
        <div
          className={`h-4 overflow-hidden rounded-full ${dark ? "bg-night-soft" : "bg-cream-deep"}`}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-label={t(`order.${kind}.title`)}
        >
          <div className={`h-full rounded-full bg-apricot transition-[width] duration-1000 ease-out ${queued ? "" : "sheen"}`} style={{ width: `${Math.max(4, progress)}%` }} />
        </div>
        <p className="mt-3 flex items-center justify-between text-[0.98rem] font-semibold" aria-live="polite">
          <span key={queued ? "queued" : message} className="animate-rise text-left">{queued ? t("order.previewPending.queued") : message}</span>
          <span className="tabular-nums">{progress} %</span>
        </p>
        {order.modes.simulated && (
          <p className="mt-5">
            <SimTag />
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Suppression des données par le client lui-même, avec confirmation.
 * N'affiche rien quand la suppression n'est pas possible (création en cours, film payé en échec).
 */
function Erase({ order, base, dark, onErased }: { order: OrderView; base: string; dark: boolean; onErased: (next: OrderView | null) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const soft = dark ? "text-cream/70" : "text-ink-soft";

  if (order.photosDeleted) {
    return (
      <p role="status" className={`mt-6 flex items-center gap-2 text-sm ${soft}`}>
        <Icon name="check" size={16} /> {t("order.erase.photosDone")}
      </p>
    );
  }
  if (!order.erasable) return null;
  const scope = order.erasable === "order" ? "order" : "photos";

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ deleted?: boolean; order?: OrderView }>(`${base}/erase`, { method: "POST" });
      onErased(r.deleted ? null : (r.order ?? null));
    } catch (e) {
      setError(t(`errors.${e instanceof ApiError ? e.code : "unexpected"}`));
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <p className="mt-6">
        <button type="button" className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4 ${soft}`} onClick={() => setOpen(true)}>
          <Icon name="lock" size={16} /> {t(scope === "order" ? "order.erase.linkOrder" : "order.erase.linkPhotos")}
        </button>
      </p>
    );
  }
  return (
    <div role="group" aria-labelledby="erase-title" className={`mx-auto mt-6 max-w-xl rounded-[1.5rem] p-5 text-left ${dark ? "bg-night-soft text-cream" : "bg-paper shadow-[var(--shadow-soft)]"}`}>
      <h2 id="erase-title" className="text-[1.25rem] font-semibold">{t(`order.erase.${scope}Title`)}</h2>
      <p className={`mt-2 text-[0.98rem] ${soft}`}>{t(`order.erase.${scope}Text`)}</p>
      {error && <p role="alert" className="mt-3 font-semibold text-danger">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className="btn bg-danger text-white" disabled={busy} onClick={confirm}>
          {t("order.erase.confirm")}
        </button>
        <button type="button" className={`btn ${dark ? "btn-light" : "btn-ghost"}`} disabled={busy} onClick={() => setOpen(false)}>
          {t("order.erase.cancel")}
        </button>
      </div>
    </div>
  );
}

function Failed({ title, text, cta, busy, onRetry, dark = false, limit, children }: { title: string; text: string; cta: string; busy: boolean; onRetry: () => void; dark?: boolean; limit?: string; children?: React.ReactNode }) {
  return (
    <div className="container-page py-16 text-center md:py-24">
      <span className={`mx-auto flex h-20 w-20 items-center justify-center rounded-full ${dark ? "bg-night-soft text-apricot" : "bg-apricot-soft text-apricot-deep"}`}>
        <Icon name="film" size={36} />
      </span>
      <h1 className="mt-6 text-[2.1rem] font-semibold md:text-[2.8rem]">{title}</h1>
      <p className={`mx-auto mt-4 max-w-lg text-[1.1rem] ${dark ? "text-cream/75" : "text-ink-soft"}`}>{limit ?? text}</p>
      {!limit && (
        <button type="button" className="btn btn-primary btn-lg mt-8" disabled={busy} onClick={onRetry}>
          {cta}
        </button>
      )}
      {children}
    </div>
  );
}

function PreviewReady({ order, names, erase }: { order: OrderView; names: string; erase: React.ReactNode }) {
  const { t, list } = useI18n();
  const adventure = order.template?.title ?? "";
  const includes = list<string[]>("order.previewReady.includes");
  return (
    <div className="container-page grid gap-8 py-6 md:py-12 lg:grid-cols-[minmax(0,22rem)_1fr] lg:items-center lg:gap-16">
      <div className="mx-auto w-full max-w-[17rem] sm:max-w-[20rem] lg:max-w-none">
        <div className="poster animate-rise ring-[6px] ring-paper">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {order.preview?.url && <img src={order.preview.url} alt={t("order.previewReady.alt", { names, adventure })} />}
          {/* L'étiquette reste sur l'image : visible sans défiler, même avec la barre fixe du bas. */}
          {order.preview?.simulated && <span className="absolute left-3 top-3 z-10"><SimTag /></span>}
        </div>
        {order.preview?.simulated && <p className="mt-4 text-[0.9rem] text-ink-soft">{t("order.previewReady.simNote")}</p>}
      </div>
      <div>
        <h1 className="text-[2.1rem] font-semibold md:text-[3rem]">{t("order.previewReady.title", { names: capitalize(names), adventure })}</h1>
        <p className="mt-4 max-w-xl text-[1.12rem] text-ink-soft">{t("order.previewReady.lead")}</p>

        <ul className="mt-6 space-y-2.5">
          <li className="flex items-start gap-2.5 font-bold text-success">
            <Icon name="check" size={20} className="mt-0.5 flex-none" /> {t("order.previewReady.offered")}
          </li>
          {includes.map((x) => (
            <li key={x} className="flex items-start gap-2.5">
              <Icon name="check" size={20} className="mt-0.5 flex-none text-apricot-deep" /> {x}
            </li>
          ))}
        </ul>

        <p className="mt-7">
          <Link href="/creer" className="inline-flex min-h-11 items-center gap-1.5 font-bold underline underline-offset-4">
            {t("order.previewReady.another")}
          </Link>
          <span className="block text-[0.92rem] text-ink-soft">{t("order.previewReady.anotherHint")}</span>
        </p>
        <p className="mt-5 max-w-xl text-[0.92rem] text-ink-soft">{t("order.previewReady.retention", { days: order.retentionDays })}</p>
        {erase}
      </div>
    </div>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function VideoReady({ order, base, names, busy, run, alert, erase }: { order: OrderView; base: string; names: string; busy: boolean; run: (fn: () => Promise<Res>) => void; alert: React.ReactNode; erase: React.ReactNode }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  // Le partage natif (téléphones surtout) n'existe que côté navigateur.
  const canShare = useSyncExternalStore(() => () => {}, () => typeof navigator.share === "function", () => false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  const shareUrl = order.shareUrl ?? "";
  const shareText = t("order.ready.shareText", { names });
  const upgradePrice = formatPrice(order.pricing.upgrade4kCents, order.pricing.currency);
  const methods: PaymentMethod[] = ["apple_pay", "google_pay", "card"];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* presse-papiers indisponible : le lien reste visible dans les boutons de partage */
    }
  };

  return (
    <Stage>
      <div className="container-page grid gap-10 pb-20 pt-4 text-cream md:pt-10 lg:grid-cols-[minmax(0,23rem)_1fr] lg:items-start lg:gap-16">
        <div className="mx-auto w-full max-w-[21rem] lg:sticky lg:top-8 lg:max-w-none">
          <div className="poster animate-rise ring-[6px] ring-night-soft">
            <video key={order.video?.url} src={order.video?.url ?? undefined} controls playsInline loop preload="metadata" aria-label={t("order.ready.title", { names })} />
            {order.options.watermark && (
              <span className="pointer-events-none absolute right-3 top-3 z-10 font-display text-[1.05rem] font-semibold text-white/80 drop-shadow-[0_1px_3px_rgb(0_0_0/0.7)]">
                {t("order.ready.watermark")}
              </span>
            )}
            {order.options.upgrade4k && <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-md bg-apricot px-2 py-0.5 text-xs font-bold text-ink">4K</span>}
          </div>
          {order.video?.simulated && (
            <p className="mt-4 rounded-2xl bg-night-soft px-4 py-3 text-[0.9rem] text-cream/85">
              <SimTag /> <span className="mt-1 block">{t("order.ready.simNote")}</span>
            </p>
          )}
        </div>

        <div>
          <h1 className="text-[2.2rem] font-semibold md:text-[3.2rem]">{t("order.ready.title", { names })}</h1>
          <p className="mt-4 max-w-xl text-[1.12rem] text-cream/75">{t("order.ready.lead")}</p>

          <a href={`${base}/video?download=1`} download className="btn btn-primary btn-lg mt-7 w-full sm:w-auto">
            <Icon name="download" /> {t("order.ready.download")}
          </a>

          <section aria-labelledby="share-title" className="mt-9">
            <h2 id="share-title" className="text-[1.4rem] font-semibold">{t("order.ready.shareTitle")}</h2>
            <div className="mt-4 flex flex-wrap gap-3">
              {canShare && (
                <button type="button" className="btn btn-light" onClick={() => navigator.share({ title: "MyPetMovie", text: shareText, url: shareUrl }).catch(() => {})}>
                  <Icon name="share" /> {t("order.ready.shareNative")}
                </button>
              )}
              <a className="btn btn-light" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`}>
                {t("order.ready.whatsapp")}
              </a>
              <a className="btn btn-light" target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}>
                {t("order.ready.facebook")}
              </a>
              <a className="btn btn-light" href={`mailto:?subject=${encodeURIComponent(shareText)}&body=${encodeURIComponent(shareUrl)}`}>
                <Icon name="mail" /> {t("order.ready.email")}
              </a>
              <button type="button" className="btn btn-light" onClick={copy}>
                <Icon name={copied ? "check" : "copy"} /> <span aria-live="polite">{copied ? t("order.ready.copied") : t("order.ready.copy")}</span>
              </button>
            </div>
            <p className="mt-3 flex items-center gap-2 text-sm text-cream/60">
              <Icon name="lock" size={16} /> {t("order.ready.shareNote")}
            </p>
          </section>

          <section aria-labelledby="options-title" className="mt-9">
            <h2 id="options-title" className="text-[1.4rem] font-semibold">{t("order.ready.optionsTitle")}</h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="rounded-[1.5rem] bg-night-soft p-5">
                <h3 className="text-[1.15rem] font-semibold">{t("order.ready.watermarkTitle")}</h3>
                <p className="mt-1 text-[0.95rem] text-cream/70">{t("order.ready.watermarkText")}</p>
                <button
                  type="button"
                  className="btn btn-light mt-4 w-full"
                  aria-pressed={!order.options.watermark}
                  disabled={busy}
                  onClick={() => run(() => api<Res>(`${base}/options`, { body: { watermark: !order.options.watermark } }))}
                >
                  {order.options.watermark ? t("order.ready.watermarkOff") : (<><Icon name="check" /> {t("order.ready.watermarkOn")}</>)}
                </button>
              </div>
              <div className="rounded-[1.5rem] bg-night-soft p-5">
                <h3 className="text-[1.15rem] font-semibold">{t("order.ready.upgradeTitle")}</h3>
                <p className="mt-1 text-[0.95rem] text-cream/70">{t("order.ready.upgradeText")}</p>
                {order.options.upgrade4k ? (
                  <p className="mt-4 flex min-h-[3.25rem] items-center justify-center gap-2 rounded-full bg-night font-bold text-apricot">
                    <Icon name="check" /> {t("order.ready.upgradeDone")}
                  </p>
                ) : upgradeOpen ? (
                  <div className="mt-4">
                    <p className="text-sm font-bold text-cream/80">{t("order.ready.upgradePay")}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {methods.map((m) => (
                        <button key={m} type="button" className="btn btn-light !min-h-11 !px-4 !py-2 !text-[0.95rem]" disabled={busy} onClick={() => run(() => api<Res>(`${base}/upgrade`, { body: { method: m } }))}>
                          {t(`checkout.methods.${m}`)}
                        </button>
                      ))}
                    </div>
                    {order.modes.payment === "mock" && <p className="mt-2 text-xs text-apricot">{t("checkout.testBanner")}</p>}
                  </div>
                ) : (
                  <>
                    <button type="button" className="btn btn-light mt-4 w-full" onClick={() => setUpgradeOpen(true)}>
                      {t("order.ready.upgradeCta", { price: upgradePrice })}
                    </button>
                    {order.pricing.isTestPricing && <p className="mt-2 text-center"><SimTag label={t("common.testPrice")} /></p>}
                  </>
                )}
              </div>
            </div>
            {alert}
          </section>

          <section className="mt-9 flex flex-col items-start gap-4 rounded-[1.5rem] border border-cream/15 p-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-display text-[1.3rem] font-semibold">{t("order.ready.anotherText")}</p>
            <Link href="/creer" className="btn btn-primary whitespace-nowrap">
              {t("order.ready.another")} <Icon name="arrow" />
            </Link>
          </section>

          <p className="mt-6 text-sm text-cream/50">{t("order.ref", { ref: order.ref })}</p>
          {erase}
          <SimInbox base={base} order={order} dark />
        </div>
      </div>
    </Stage>
  );
}

/** En simulation uniquement : montre au testeur les e-mails que le client aurait reçus. */
function SimInbox({ base, order, dark = false }: { base: string; order: OrderView; dark?: boolean }) {
  const { t } = useI18n();
  const [emails, setEmails] = useState<{ kind: string; toEmail: string; subject: string; body: string; link: string | null }[]>([]);
  useEffect(() => {
    if (order.modes.email !== "mock") return;
    api<{ emails: typeof emails }>(`${base}/emails`).then((r) => setEmails(r.emails)).catch(() => {});
  }, [base, order.status, order.modes.email]);
  if (emails.length === 0) return null;
  return (
    <details className={`mx-auto mt-6 max-w-xl rounded-[1.5rem] border border-dashed p-5 text-left ${dark ? "border-cream/30 text-cream" : "border-ink/30"}`}>
      <summary className="flex min-h-11 items-center gap-2 font-bold">
        <SimTag /> {t("order.inbox.title")} ({emails.length})
      </summary>
      <p className={`mt-2 text-sm ${dark ? "text-cream/70" : "text-ink-soft"}`}>{t("order.inbox.text")}</p>
      <ul className="mt-4 space-y-4">
        {emails.map((mail, i) => (
          <li key={i} className={`rounded-2xl p-4 ${dark ? "bg-night-soft" : "bg-paper"}`}>
            <p className="text-sm opacity-70">{t("order.inbox.to", { email: mail.toEmail })}</p>
            <p className="font-bold">{mail.subject}</p>
            <p className="mt-2 whitespace-pre-line break-words text-[0.9rem] opacity-85">{mail.body}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}
