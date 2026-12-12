"use client";

import Link from "next/link";
import { Icon } from "../Icon";
import { useI18n } from "../I18nProvider";
import { Logo } from "../Logo";

/** Habillage commun du parcours de création : logo, étapes, et rien qui distraie. */
export function FlowShell({ step, children, footer }: { step: 1 | 2 | 3; children: React.ReactNode; footer?: React.ReactNode }) {
  const { t, list } = useI18n();
  const steps = list<string[]>("create.steps");
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-ink/5 bg-cream">
        <div className="container-page flex h-16 items-center justify-between">
          <Logo label={t("nav.home")} />
          <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-semibold text-ink-soft hover:text-ink">
            <Icon name="x" size={18} /> {t("create.quit")}
          </Link>
        </div>
      </header>
      <nav aria-label={t("create.stepOf", { n: step })} className="bg-paper">
        <ol className="container-page flex items-center gap-2 py-3 md:gap-4">
          {steps.map((label, i) => {
            const n = i + 1;
            const state = n < step ? "done" : n === step ? "current" : "todo";
            return (
              <li key={label} className="flex flex-1 items-center gap-2 md:gap-3" aria-current={state === "current" ? "step" : undefined}>
                <span
                  className={`flex h-8 w-8 flex-none items-center justify-center rounded-full text-sm font-bold ${
                    state === "done" ? "bg-success text-white" : state === "current" ? "bg-ink text-cream" : "bg-cream-deep text-ink-soft"
                  }`}
                >
                  {state === "done" ? <Icon name="check" size={16} /> : n}
                </span>
                <span className={`text-[0.92rem] font-bold leading-tight ${state === "todo" ? "text-ink-soft" : ""} ${state !== "current" ? "hidden sm:inline" : ""}`}>
                  {label}
                </span>
                {n < steps.length && <span className="h-0.5 flex-1 rounded bg-cream-deep" aria-hidden="true" />}
              </li>
            );
          })}
        </ol>
      </nav>
      <main id="contenu" className="flex-1 pb-36">
        {children}
      </main>
      {footer && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-ink/10 bg-paper/95 backdrop-blur-md">
          <div className="container-page flex items-center justify-between gap-3 py-3">{footer}</div>
        </div>
      )}
    </div>
  );
}
