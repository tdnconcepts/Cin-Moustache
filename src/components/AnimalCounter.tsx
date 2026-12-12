"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

/**
 * Compteur d'animaux de la page d'accueil. Le nombre reçu est le vrai total (voir settings.ts) :
 * ce composant se contente de l'animer brièvement jusqu'à sa valeur exacte, jamais au-delà.
 * Sans JavaScript ou avec les animations réduites, le chiffre exact est affiché directement.
 */
export function AnimalCounter({ value, template, locale }: { value: number; template: string; locale: string }) {
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const from = Math.floor(value * 0.9);
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / 1200);
        setShown(Math.round(from + (value - from) * (1 - Math.pow(1 - p, 3))));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value]);

  const [before, after] = template.split("{count}");
  const format = (n: number) => new Intl.NumberFormat(locale).format(n);
  return (
    <p ref={ref} className="mt-7 inline-flex items-center gap-3 rounded-full bg-paper py-2 pl-2 pr-5 text-[1rem] font-semibold shadow-[var(--shadow-soft)]" aria-label={`${before}${format(value)}${after}`}>
      <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-apricot-soft text-apricot-deep" aria-hidden="true">
        <Icon name="paw" size={18} />
      </span>
      <span aria-hidden="true">
        {before}
        <span className="font-display text-[1.25rem] font-semibold tabular-nums text-apricot-deep">{format(shown)}</span>
        {after}
      </span>
    </p>
  );
}
