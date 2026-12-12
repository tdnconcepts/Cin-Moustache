"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useT } from "./I18nProvider";
import { isIllustration } from "@/lib/catalog";

/**
 * Affiche verticale qui devient vidéo à la demande.
 *  - rien n'est téléchargé avant l'interaction (preload="none") : la page reste légère ;
 *  - une seule vidéo joue à la fois sur tout le site ;
 *  - `autoplayInView` (réservé à UNE vidéo vedette) lance la lecture quand l'affiche est visible,
 *    sauf si la personne préfère les animations réduites.
 */
let current: HTMLVideoElement | null = null;

export function VideoPoster({
  poster,
  video,
  alt,
  className = "",
  autoplayInView = false,
  placeholder = true,
  priority = false,
  children,
}: {
  poster: string | null;
  video: string | null;
  alt: string;
  className?: string;
  autoplayInView?: boolean;
  placeholder?: boolean;
  priority?: boolean;
  children?: React.ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [armed, setArmed] = useState(false); // la balise <video> n'est montée qu'au premier besoin

  const wantsPlay = useRef(false);
  const start = () => {
    const el = ref.current;
    if (!el) return;
    wantsPlay.current = false;
    if (current && current !== el) current.pause();
    current = el;
    el.play().catch(() => setPlaying(false));
  };
  const play = () => {
    wantsPlay.current = true;
    if (armed) start();
    else setArmed(true); // la lecture démarre dans l'effet ci-dessous, une fois la balise <video> montée
  };
  useEffect(() => {
    if (armed && wantsPlay.current) start();
  }, [armed]);
  const pause = () => ref.current?.pause();

  useEffect(() => {
    if (!autoplayInView || !video || !box.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && entry.intersectionRatio > 0.6) {
          if (!current || current === ref.current || current.paused) play();
        } else if (ref.current && !ref.current.paused) pause();
      },
      { threshold: [0, 0.6] }
    );
    io.observe(box.current);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoplayInView, video]);

  return (
    <div ref={box} className={`poster group ${className}`}>
      {poster && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt={alt} loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : undefined} />
      )}
      {video && armed && (
        <video
          ref={ref}
          src={video}
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className={`transition-opacity duration-300 ${playing ? "opacity-100" : "opacity-0"}`}
        />
      )}
      {placeholder && process.env.NEXT_PUBLIC_PLACEHOLDER_MEDIA !== "false" && <span className="tag-sim absolute left-3 top-3 z-10">{t(isIllustration(poster) ? "common.illustrationMedia" : "common.placeholderMedia")}</span>}
      {children}
      {video && (
        <button
          type="button"
          onClick={() => (playing ? pause() : play())}
          aria-label={`${playing ? t("common.pause") : t("common.play")} — ${alt}`}
          className="absolute inset-0 z-20 flex items-end justify-end rounded-[inherit] p-3"
        >
          <span
            className={`flex h-11 w-11 items-center justify-center rounded-full bg-paper/95 text-ink shadow-lg transition-all duration-200 ${
              playing ? "scale-75 opacity-0 group-hover:opacity-90 group-focus-within:opacity-90" : "opacity-95 group-hover:scale-110"
            }`}
          >
            <Icon name={playing ? "pause" : "play"} size={20} />
          </span>
        </button>
      )}
    </div>
  );
}
