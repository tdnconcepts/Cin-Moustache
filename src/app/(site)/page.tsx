import Link from "next/link";
import { Accent } from "@/components/Accent";
import { AnimalCounter } from "@/components/AnimalCounter";
import { PhotoToFilm } from "@/components/PhotoToFilm";
import { HomeCatalog } from "@/components/HomeCatalog";
import { Icon } from "@/components/Icon";
import { VideoPoster } from "@/components/VideoPoster";
import { createT, formatPrice, getMessages, getNode } from "@/i18n";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { isIllustration } from "@/lib/catalog";
import { loadPublicCatalog } from "@/server/public-data";

type Item = { title: string; text: string };

function Cta({ label, large = true }: { label: string; large?: boolean }) {
  return (
    <Link href="/creer" className={`btn btn-primary ${large ? "btn-lg" : ""}`}>
      {label} <Icon name="arrow" />
    </Link>
  );
}

export default async function HomePage() {
  const messages = getMessages();
  const t = createT(messages);
  const { catalog, pricing, animalCount } = await loadPublicCatalog(DEFAULT_LOCALE);

  const featured = catalog.templates.filter((tpl) => tpl.featured && !tpl.custom);
  const [star, left, right] = [featured[0], featured[2] ?? featured[1], featured[1]];
  // « Avant / après » : la photo d'illustration va avec l'affiche d'illustration, le dessin avec le dessin.
  const illustrated = isIllustration(star?.posterUrl);
  const steps = getNode<Item[]>(messages, "home.steps.items");
  const receive = getNode<Item[]>(messages, "home.receive.items");
  const trust = getNode<Item[]>(messages, "home.trust.items");
  const faq = getNode<{ q: string; a: string }[]>(messages, "home.faq.items");
  const bullets = getNode<string[]>(messages, "home.hero.bullets");
  const trustIcons = ["lock", "shield", "eye"];

  return (
    <>
      {/* ───────── Héros : une promesse, un bouton ───────── */}
      <section className="overflow-hidden">
        <div className="container-page grid gap-x-8 gap-y-7 pb-16 pt-7 md:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:grid-rows-[auto_auto] lg:gap-y-0 lg:pb-24">
          <div className="animate-rise lg:col-start-1 lg:row-start-1 lg:self-end">
            <p className="eyebrow">{t("home.hero.eyebrow")}</p>
            <h1 className="mt-4 text-[2.55rem] font-semibold sm:mt-5 sm:text-[3.8rem] lg:text-[4.6rem]">
              {t("home.hero.title1")}
              <br />
              <em className="accent accent-apricot">{t("home.hero.title2")}</em>
            </h1>
          </div>

          {/* Sur téléphone, le bouton passe avant le texte, juste sous les affiches. */}
          <div className="flex animate-rise flex-col lg:col-start-1 lg:row-start-2 lg:self-start">
            <p className="order-2 mt-7 max-w-xl text-[1.15rem] text-ink-soft md:text-[1.25rem] lg:order-none">{t("home.hero.lead")}</p>
            <div className="order-1 mt-3 flex flex-col items-stretch gap-4 sm:flex-row sm:items-center lg:order-none lg:mt-8">
              <Cta label={t("common.cta")} />
            </div>
            <ul className="order-3 mt-7 flex flex-col gap-2.5 text-[1rem] font-semibold sm:flex-row sm:flex-wrap sm:gap-x-6">
              {bullets.map((b) => (
                <li key={b} className="flex items-center gap-2">
                  <Icon name="check" size={18} className="flex-none text-apricot-deep" />
                  {b}
                </li>
              ))}
            </ul>
            {animalCount !== null && (
              <div className="order-4">
                <AnimalCounter value={animalCount} template={t(animalCount === 0 ? "home.hero.counterZero" : animalCount === 1 ? "home.hero.counterOne" : "home.hero.counter")} locale={DEFAULT_LOCALE} />
              </div>
            )}
          </div>

          {star && (
            <div className="relative row-start-2 mx-auto w-full max-w-[17.5rem] sm:max-w-[26rem] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-w-[30rem] lg:self-center">
              <div className="relative flex items-center justify-center py-4">
                {left && (
                  <div className="absolute left-0 w-[42%] -rotate-[8deg]">
                    <div className="poster">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={left.posterUrl ?? ""} alt="" loading="eager" />
                    </div>
                  </div>
                )}
                {right && (
                  <div className="absolute right-0 w-[42%] rotate-[7deg]">
                    <div className="poster">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={right.posterUrl ?? ""} alt="" loading="eager" />
                    </div>
                  </div>
                )}
                {/* « Votre animal » : la photo de départ, épinglée à côté des affiches */}
                <figure aria-hidden="true" className="absolute -left-2 bottom-[18%] z-30 w-[32%] sm:bottom-[13%] -rotate-[7deg] rounded-md bg-white p-1.5 pb-0 shadow-[0_12px_28px_rgb(42_27_51/0.25)] sm:-left-5 sm:p-2 sm:pb-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={illustrated ? "/media/home/before-example.webp" : "/media/home/before.webp"} alt="" loading="eager" className="aspect-[4/5] w-full rounded-sm object-cover" />
                  <figcaption className="whitespace-nowrap py-1 text-center font-display text-[0.7rem] font-semibold italic leading-tight sm:py-2 sm:text-[1.05rem]">{t("home.hero.yourPet")}</figcaption>
                  <svg viewBox="0 0 100 80" className="absolute -right-[46%] -top-[30%] w-[52%] text-apricot-deep" fill="none" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 74 C 24 30, 54 14, 90 22 M72 8 L91 22 L74 38" stroke="var(--color-cream)" strokeWidth="13" />
                    <path d="M10 74 C 24 30, 54 14, 90 22 M72 8 L91 22 L74 38" stroke="currentColor" strokeWidth="6" />
                  </svg>
                </figure>
                <div className="relative z-10 w-[58%]">
                  <VideoPoster
                    poster={star.posterUrl}
                    video={star.videoUrl}
                    alt={t("home.hero.posterLabel", { title: star.title })}
                    autoplayInView
                    priority
                    className="ring-[6px] ring-paper"
                  />
                  <div className="ticket absolute -bottom-5 left-1/2 z-30 w-max max-w-[170%] -translate-x-1/2 px-4 py-2 text-center shadow-lg sm:max-w-[115%] sm:px-6 sm:py-2.5">
                    <span className="block text-[0.62rem] font-bold uppercase tracking-[0.1em] text-apricot-deep sm:text-[0.7rem] sm:tracking-[0.16em]">{t("common.freePreview")}</span>
                    <span className="font-display text-[1.05rem] font-semibold">{star.title}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ───────── Comment ça marche : trois étapes, et la preuve en images ───────── */}
      <section id="comment" className="bg-paper py-16 md:py-24">
        <div className="container-page grid items-center gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-20">
          <div className="lg:order-2">
            <h2 className="text-[2.1rem] font-semibold md:text-[2.9rem]"><Accent text={t("home.steps.title")} /></h2>
            <ol className="mt-8 space-y-7">
              {steps.map((step, i) => (
                <li key={step.title} className="flex gap-5">
                  <span className="w-10 flex-none font-display text-[3rem] font-semibold italic leading-[0.9] text-apricot-deep" aria-hidden="true">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-[1.4rem] font-semibold">{step.title}</h3>
                    <p className="mt-1 text-[1.05rem] text-ink-soft">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-9">
              <Cta label={t("common.cta")} />
            </div>
          </div>
          <PhotoToFilm
            before={illustrated ? "/media/home/before-example.webp" : "/media/home/before.webp"}
            after={star?.posterUrl ?? ""}
            beforeLabel={t("home.proof.before")}
            afterLabel={t("home.proof.after")}
            caption={t("home.proof.caption")}
            note={t(illustrated ? "home.proof.note" : "home.proof.noteDrawn")}
            tag={process.env.NEXT_PUBLIC_PLACEHOLDER_MEDIA !== "false" ? t(illustrated ? "common.illustrationMedia" : "common.placeholderMedia") : null}
          />
        </div>
      </section>

      {/* ───────── Les aventures ───────── */}
      <section id="aventures" className="py-16 md:py-24">
        <div className="container-page">
          <h2 className="text-[2.1rem] font-semibold md:text-[2.9rem]"><Accent text={t("home.catalog.title")} /></h2>
          <p className="mb-6 mt-3 max-w-2xl text-[1.1rem] text-ink-soft">{t("home.catalog.lead")}</p>
          <HomeCatalog catalog={catalog} />
          <p className="mt-8 text-sm text-ink-soft">{t(illustrated ? "home.catalog.note" : "home.catalog.noteDrawn")}</p>
        </div>
      </section>

      {/* ───────── Le prix, l'aperçu offert, et ce qui rassure ───────── */}
      <section className="bg-paper py-16 md:py-24">
        <div className="container-page">
          <div className="grid gap-12 lg:grid-cols-[1.25fr_0.75fr] lg:items-center lg:gap-20">
            <div>
              <h2 className="text-[2.1rem] font-semibold md:text-[2.9rem]"><Accent text={t("home.receive.title")} /></h2>
              <p className="mt-5 max-w-xl text-[1.12rem] text-ink-soft">{t("home.receive.offer")}</p>
              <ul className="mt-7 space-y-4">
                {receive.map((item) => (
                  <li key={item.title} className="flex items-start gap-3">
                    <Icon name="check" size={22} className="mt-0.5 flex-none text-apricot-deep" />
                    <p>
                      <strong>{item.title}.</strong> <span className="text-ink-soft">{item.text}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mx-auto w-full max-w-sm" style={{ filter: "drop-shadow(0 14px 26px rgb(42 27 51 / 0.14))" }}>
              <aside className="ticket !bg-cream p-8 text-center">
                <p className="text-sm font-bold uppercase tracking-[0.14em] text-ink-soft">{t("home.receive.priceLabel")}</p>
                <p className="mt-2 font-display text-[3.6rem] font-semibold leading-none">{formatPrice(pricing.videoCents, pricing.currency)}</p>
                {pricing.isTestPricing && <p className="tag-sim mt-3">{t("common.testPrice")}</p>}
                <p className="mt-4 text-ink-soft">{t("home.receive.priceNote", { price: formatPrice(pricing.upgrade4kCents, pricing.currency) })}</p>
                <Link href="/creer" className="btn btn-primary mt-6 w-full">
                  {t("common.ctaShort")} <Icon name="arrow" />
                </Link>
                {pricing.isTestPricing && <p className="mt-4 text-xs text-ink-soft">{t("home.receive.testNote")}</p>}
              </aside>
            </div>
          </div>

          <ul className="mt-14 grid gap-8 border-t border-ink/10 pt-10 md:mt-20 md:grid-cols-3 md:gap-10">
            {trust.map((item, i) => (
              <li key={item.title} className="flex gap-3">
                <Icon name={trustIcons[i]} size={24} className="mt-0.5 flex-none text-ink" />
                <div>
                  <p className="text-[1.08rem] font-bold">{item.title}</p>
                  <p className="mt-1 text-[0.98rem] text-ink-soft">{item.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ───────── Questions ───────── */}
      <section id="questions" className="py-16 md:py-24">
        <div className="container-page max-w-3xl">
          <h2 className="text-[2.1rem] font-semibold md:text-[2.9rem]"><Accent text={t("home.faq.title")} /></h2>
          <div className="mt-8 divide-y divide-ink/10 border-y border-ink/10">
            {faq.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex min-h-16 list-none items-center justify-between gap-4 py-4 text-[1.15rem] font-bold [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <Icon name="chevron" size={22} className="flex-none transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <p className="pb-6 pr-10 text-[1.05rem] text-ink-soft">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ───────── Dernier appel ───────── */}
      <section className="pb-20">
        <div className="container-page">
          <div className="rounded-[2.25rem] bg-apricot px-6 py-14 text-center md:px-12 md:py-20">
            <h2 className="mx-auto max-w-3xl text-[2.2rem] font-semibold md:text-[3.2rem]"><Accent text={t("home.final.title")} tone="ink" /></h2>
            <p className="mx-auto mt-4 max-w-xl text-[1.15rem] font-medium">{t("home.final.text")}</p>
            <Link href="/creer" className="btn btn-lg mt-8 bg-ink text-cream shadow-[0_4px_0_#000] hover:-translate-y-0.5">
              {t("common.cta")} <Icon name="arrow" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
