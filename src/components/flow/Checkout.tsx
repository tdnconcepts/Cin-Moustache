"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "../Icon";
import { useI18n } from "../I18nProvider";
import { Logo } from "../Logo";
import { petNames, useOrder } from "./useOrder";
import { api, ApiError } from "@/lib/api";
import { formatPrice } from "@/i18n";
import type { PaymentMethod } from "@/lib/types";

const METHODS: PaymentMethod[] = ["apple_pay", "google_pay", "card"];

/**
 * Paiement. Aujourd'hui entièrement fictif : aucune donnée bancaire n'est saisie ni transmise.
 * Avec Stripe, le bloc « moyen de paiement » sera remplacé par le Payment Element ; le reste ne bouge pas.
 */
export function Checkout() {
  const { t } = useI18n();
  const router = useRouter();
  const { token, base, order, missing } = useOrder();
  // Tant que rien n'est saisi, on reprend l'adresse déjà connue de la commande.
  const [typedEmail, setEmail] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [upgrade4k, setUpgrade4k] = useState(false);
  const [decline, setDecline] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cette page n'a de sens que pour une commande dont l'aperçu est prêt et pas encore payée.
  useEffect(() => {
    if (missing || (order && order.status !== "preview_ready")) router.replace(`/commande/${token}`);
  }, [missing, order, router, token]);

  if (!order || order.status !== "preview_ready") {
    return <p role="status" className="p-16 text-center text-lg font-semibold text-ink-soft">{t("common.loading")}</p>;
  }

  const email = typedEmail ?? order.email ?? "";
  const { pricing } = order;
  const total = pricing.videoCents + (upgrade4k ? pricing.upgrade4kCents : 0);
  const price = (cents: number) => formatPrice(cents, pricing.currency);
  const names = petNames(order, t("create.animals.unnamed"));
  const isTest = order.modes.payment === "mock";

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaying(true);
    setError(null);
    try {
      await api(`${base}/pay`, { body: { email, method, upgrade4k, simulateDecline: decline } });
      router.push(`/commande/${token}`);
    } catch (err) {
      setError(t(`errors.${err instanceof ApiError ? err.code : "unexpected"}`));
      setPaying(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-ink/5">
        <div className="container-page flex h-16 items-center justify-between">
          <Logo label={t("nav.home")} />
          <span className="flex items-center gap-1.5 text-[0.95rem] font-semibold text-ink-soft">
            <Icon name="lock" size={18} /> <span className="hidden sm:inline">{t("home.trust.items.1.title")}</span>
          </span>
        </div>
      </header>

      <main id="contenu" className="container-page flex-1 py-8 md:py-12">
        <Link href={`/commande/${token}`} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink-soft hover:text-ink">
          <Icon name="back" size={18} /> {t("checkout.back")}
        </Link>
        <h1 className="mt-3 text-[2.1rem] font-semibold md:text-[2.8rem]">{t("checkout.title")}</h1>

        {isTest && (
          <p className="mt-5 flex items-start gap-2.5 rounded-2xl bg-cream-deep px-4 py-3 font-semibold">
            <span className="tag-sim mt-0.5 flex-none">{t("common.simulation")}</span> {t("checkout.testBanner")}
          </p>
        )}

        <form onSubmit={pay} className="mt-8 grid gap-8 lg:grid-cols-[1fr_24rem] lg:items-start">
          <div className="space-y-6">
            <section className="card p-6 md:p-8">
              <label htmlFor="email" className="block text-[1.2rem] font-bold">{t("checkout.emailLabel")}</label>
              <p id="email-hint" className="mt-1 text-[0.98rem] text-ink-soft">{t("checkout.emailHint")}</p>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                aria-describedby="email-hint"
                className="field mt-3"
                placeholder={t("checkout.emailPlaceholder")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </section>

            <section className="card p-6 md:p-8">
              <fieldset>
                <legend className="text-[1.2rem] font-bold">{t("checkout.methodLabel")}</legend>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  {METHODS.map((m) => (
                    <label
                      key={m}
                      className={`flex min-h-16 items-center gap-3 rounded-2xl px-4 py-3 font-bold transition-shadow ${
                        method === m ? "bg-apricot-soft/50 shadow-[inset_0_0_0_2.5px_var(--color-ink)]" : "bg-white shadow-[inset_0_0_0_1.5px_rgb(42_27_51/0.25)]"
                      }`}
                    >
                      <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="h-5 w-5 accent-[var(--color-ink)]" />
                      {t(`checkout.methods.${m}`)}
                    </label>
                  ))}
                </div>
              </fieldset>

              {method === "card" ? (
                <div className="mt-5 grid gap-4 sm:grid-cols-2" aria-live="polite">
                  <div className="sm:col-span-2">
                    <label htmlFor="card-number" className="block font-bold">{t("checkout.cardNumber")}</label>
                    <input id="card-number" className="field mt-2 bg-cream text-ink-soft" value="4242 4242 4242 4242" readOnly aria-describedby="card-test" />
                  </div>
                  <div>
                    <label htmlFor="card-exp" className="block font-bold">{t("checkout.cardExpiry")}</label>
                    <input id="card-exp" className="field mt-2 bg-cream text-ink-soft" value="12 / 34" readOnly />
                  </div>
                  <div>
                    <label htmlFor="card-cvc" className="block font-bold">{t("checkout.cardCvc")}</label>
                    <input id="card-cvc" className="field mt-2 bg-cream text-ink-soft" value="123" readOnly />
                  </div>
                  <p id="card-test" className="text-[0.95rem] font-semibold text-ink-soft sm:col-span-2">{t("checkout.cardTest")}</p>
                </div>
              ) : (
                <p className="mt-5 rounded-2xl bg-cream px-4 py-3 text-[0.98rem] text-ink-soft" aria-live="polite">
                  {t("checkout.walletTest", { method: t(`checkout.methods.${method}`) })}
                </p>
              )}

              {isTest && (
                <label className="mt-5 flex min-h-11 items-center gap-3 rounded-xl border border-dashed border-ink/30 px-4 py-2 text-[0.95rem] font-semibold">
                  <input type="checkbox" checked={decline} onChange={(e) => setDecline(e.target.checked)} className="h-5 w-5 accent-[var(--color-ink)]" />
                  <span className="tag-sim">{t("common.simulation")}</span> {t("checkout.simulateDecline")}
                </label>
              )}
            </section>
          </div>

          <aside className="card p-6 md:p-8 lg:sticky lg:top-6">
            <h2 className="text-[1.4rem] font-semibold">{t("checkout.summary")}</h2>
            <div className="mt-5 flex gap-4">
              <div className="poster w-20 flex-none !rounded-xl !shadow-none">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {order.preview?.url && <img src={order.preview.url} alt="" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold leading-snug">{t("checkout.film")}</p>
                <p className="mt-1 text-[0.95rem] text-ink-soft">{t("checkout.filmDetail", { adventure: order.template?.title ?? "", names })}</p>
              </div>
              <p className="font-bold tabular-nums">{price(pricing.videoCents)}</p>
            </div>

            <label className={`mt-5 flex items-start gap-3 rounded-2xl p-4 transition-shadow ${upgrade4k ? "bg-apricot-soft/50 shadow-[inset_0_0_0_2.5px_var(--color-ink)]" : "bg-cream"}`}>
              <input type="checkbox" checked={upgrade4k} onChange={(e) => setUpgrade4k(e.target.checked)} className="mt-1 h-5 w-5 flex-none accent-[var(--color-ink)]" />
              <span className="flex-1">
                <span className="block font-bold">{t("checkout.upgrade")}</span>
                <span className="block text-[0.92rem] text-ink-soft">{t("checkout.upgradeDetail")}</span>
              </span>
              <span className="font-bold tabular-nums">+ {price(pricing.upgrade4kCents)}</span>
            </label>

            <div className="mt-5 flex items-baseline justify-between border-t border-ink/10 pt-5">
              <span className="text-[1.15rem] font-bold">{t("checkout.total")}</span>
              <span className="font-display text-[2rem] font-semibold tabular-nums" data-testid="total">{price(total)}</span>
            </div>
            {pricing.isTestPricing && <p className="mt-1 text-right text-sm font-semibold text-ink-soft">{t("checkout.testPricing")}</p>}

            {error && (
              <p role="alert" className="mt-4 flex items-start gap-2 rounded-2xl bg-[#fbe4e1] px-4 py-3 font-semibold text-danger">
                <Icon name="alert" size={20} className="mt-0.5 flex-none" /> {error}
              </p>
            )}

            <button type="submit" className="btn btn-primary btn-lg mt-5 w-full" disabled={paying}>
              <Icon name="lock" size={20} /> {paying ? t("checkout.paying") : t("checkout.pay", { price: price(total) })}
            </button>
            <p className="mt-4 text-[0.88rem] text-ink-soft">{t("checkout.secure")}</p>
            <p className="mt-2 text-[0.88rem] text-ink-soft">
              <Link href="/conditions-de-vente" className="underline underline-offset-2">{t("checkout.terms")}</Link>
            </p>
          </aside>
        </form>
      </main>
    </div>
  );
}
