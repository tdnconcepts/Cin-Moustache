"use client";

import { createContext, useContext, useMemo } from "react";
import { createT, getNode, type TFunction } from "@/i18n";

type Ctx = { locale: string; messages: unknown; t: TFunction };
const I18nContext = createContext<Ctx | null>(null);

/** Met les textes à disposition des composants interactifs (côté navigateur). */
export function I18nProvider({ locale, messages, children }: { locale: string; messages: unknown; children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, messages, t: createT(messages) }), [locale, messages]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("I18nProvider manquant");
  return { ...ctx, list: <T,>(key: string) => getNode<T>(ctx.messages, key) };
}

export function useT(): TFunction {
  return useI18n().t;
}
