"use client";

/**
 * Briques d'interface du centre de contrôle (outil interne, en français uniquement).
 * Styles : classes .cc-* de globals.css (mêmes couleurs que la marque, en plus compact).
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Any = any;

// ───────── formats ─────────
export const euro = (cents: number | null | undefined, currency = "EUR") =>
  cents == null ? "—" : new Intl.NumberFormat("fr", { style: "currency", currency }).format(cents / 100);
export const eur = (value: number | null | undefined, digits = 2) =>
  value == null || !Number.isFinite(value) ? "—" : new Intl.NumberFormat("fr", { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
export const pct = (v: number | null | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? "—" : `${(v * 100).toFixed(digits)} %`);
export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("fr", { dateStyle: "short", timeStyle: "short" }) : "—");
export function ago(iso: string | null | undefined) {
  if (!iso) return "—";
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return `il y a ${Math.round(s / 86400)} j`;
}
export const errorCode = (e: unknown) => (e instanceof ApiError ? e.code : "erreur");

// ───────── personne connectée ─────────
export interface ActorInfo { id: string | null; name: string; email: string | null; role: "owner" | "member" }
export const ActorContext = createContext<ActorInfo | null>(null);
export const useActor = () => useContext(ActorContext);

// ───────── navigation par l'adresse (liens partageables entre collègues) ─────────
export interface Nav { section: string; params: Record<string, string>; go: (section: string, params?: Record<string, string>) => void; set: (params: Record<string, string | null>) => void }
export const NavContext = createContext<Nav>({ section: "dashboard", params: {}, go: () => {}, set: () => {} });
export const useNav = () => useContext(NavContext);

// ───────── chargement ─────────
export function useLoad<T = Any>(path: string | null, intervalMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    if (!path) return;
    try {
      setData(await api<T>(path));
      setError("");
    } catch (e) {
      setError(errorCode(e));
    }
  }, [path]);
  useEffect(() => {
    const first = setTimeout(reload, 0);
    const id = intervalMs ? setInterval(reload, intervalMs) : null;
    return () => {
      clearTimeout(first);
      if (id) clearInterval(id);
    };
  }, [reload, intervalMs]);
  return { data, error, reload, setData };
}

// ───────── notifications ─────────
type ToastItem = { id: number; text: string; tone: "ok" | "error" };
const ToastContext = createContext<(text: string, tone?: "ok" | "error") => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 3500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed bottom-5 right-5 z-50 flex flex-col gap-2">
        {items.map((t) => (
          <p key={t.id} role="status" className={`cc-card pointer-events-auto px-4 py-3 font-semibold ${t.tone === "error" ? "!bg-[#fbe4e1] text-danger" : "!bg-[#dff1e6] text-success"}`}>{t.text}</p>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// ───────── mise en page ─────────
export function PageHeader({ title, subtitle, actions, back }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode; back?: { label: string; onClick: () => void } }) {
  return (
    <header className="mb-6">
      {back && <button type="button" onClick={back.onClick} className="mb-2 text-sm font-bold text-ink-soft hover:text-ink">← {back.label}</button>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[1.75rem] font-semibold leading-tight">{title}</h1>
          {subtitle && <p className="mt-1 max-w-3xl text-ink-soft">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Card({ title, actions, children, className = "", padded = true }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; padded?: boolean }) {
  return (
    <section className={`cc-card ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/5 px-5 py-3.5">
          {title && <h2 className="text-[1.02rem] font-bold">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, note, tone }: { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: "ok" | "warn" | "bad" }) {
  const color = tone === "bad" ? "text-danger" : tone === "warn" ? "text-apricot-deep" : tone === "ok" ? "text-success" : "";
  return (
    <div className="cc-card p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">{label}</p>
      <p className={`mt-1 font-display text-[1.7rem] font-semibold leading-tight tabular-nums ${color}`}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-ink-soft">{note}</p>}
    </div>
  );
}

export function Table({ head, children, empty, emptyText = "Rien à afficher pour le moment." }: { head: React.ReactNode[]; children: React.ReactNode; empty?: boolean; emptyText?: string }) {
  return (
    <div className="cc-card overflow-x-auto">
      <table className="cc-table min-w-[40rem]">
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <p className="p-6 text-center text-ink-soft">{emptyText}</p>}
    </div>
  );
}

const TONES: Record<string, string> = {
  neutral: "bg-cream-deep text-ink-soft",
  info: "bg-[#e6e9f8] text-[#33408f]",
  ok: "bg-[#dff1e6] text-success",
  warn: "bg-apricot-soft text-apricot-deep",
  bad: "bg-[#fbe4e1] text-danger",
  dark: "bg-ink text-cream",
};
export function Pill({ children, tone = "neutral", title }: { children: React.ReactNode; tone?: keyof typeof TONES; title?: string }) {
  return <span title={title} className={`cc-pill ${TONES[tone]}`}>{children}</span>;
}

/** Libellés d'état partagés (commandes, générations, tâches, recettes, publication). */
export const STATUS: Record<string, [string, keyof typeof TONES]> = {
  draft: ["Brouillon", "neutral"], preview_pending: ["Aperçu en cours", "info"], preview_failed: ["Aperçu en échec", "bad"],
  preview_ready: ["Aperçu prêt", "warn"], video_pending: ["Film en cours", "info"], video_failed: ["Film en échec", "bad"],
  video_ready: ["Film livré", "ok"], queued: ["En file", "neutral"], processing: ["En cours", "info"], running: ["En cours", "info"],
  assembling: ["Montage", "info"], completed: ["Terminé", "ok"], done: ["Terminé", "ok"], failed: ["Échec", "bad"], blocked: ["Bloqué", "warn"],
  cancelled: ["Annulé", "neutral"], succeeded: ["Accepté", "ok"], declined: ["Refusé", "bad"], published: ["Publiée", "ok"],
  review: ["En relecture", "warn"], validated: ["Validée", "ok"], archived: ["Archivée", "neutral"], submitted: ["En attente", "info"],
};
export function Status({ value }: { value: string }) {
  const [label, tone] = STATUS[value] ?? [value, "neutral"];
  return <Pill tone={tone}>{label}</Pill>;
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly (readonly [T, React.ReactNode])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="tablist" className="cc-tabs mb-5">
      {tabs.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} className="cc-tab" onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="cc-card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="font-display text-lg font-semibold">{title}</p>
      {children && <div className="max-w-lg text-ink-soft">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="cc-label">{label}{hint && <span className="cc-hint">{hint}</span>}</span>
      {children}
    </label>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "ok" | "bad"; children: React.ReactNode }) {
  const cls = { info: "bg-cream-deep", warn: "bg-apricot-soft", ok: "bg-[#dff1e6]", bad: "bg-[#fbe4e1] text-danger" }[tone];
  return <div className={`rounded-xl px-4 py-3 text-[0.88rem] ${cls}`}>{children}</div>;
}

/** Fenêtre modale simple (dialog natif). */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className={`cc m-auto w-[calc(100%-2rem)] rounded-2xl p-0 shadow-[var(--shadow-lift)] backdrop:bg-night/60 ${wide ? "max-w-5xl" : "max-w-xl"}`}>
      <div className="flex items-center justify-between border-b border-ink/10 px-5 py-3.5">
        <h2 className="text-lg font-bold">{title}</h2>
        <button type="button" onClick={onClose} className="cc-btn cc-btn-sm" aria-label="Fermer">✕</button>
      </div>
      <div className="max-h-[80dvh] overflow-y-auto p-5">{open && children}</div>
    </dialog>
  );
}

export function CopyButton({ text, label = "Copier" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="cc-btn cc-btn-sm" onClick={async () => {
      await navigator.clipboard.writeText(text).catch(() => {});
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    }}>{done ? "Copié ✓" : label}</button>
  );
}

/** Zone de dépôt de fichiers (glisser-déposer ou bouton). */
export function DropZone({ accept, multiple = true, onFiles, children }: { accept: string; multiple?: boolean; onFiles: (files: File[]) => void; children?: React.ReactNode }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className="cc-dropzone flex flex-col items-center justify-center gap-2 px-4 py-6 text-center"
      data-over={over}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = [...e.dataTransfer.files]; if (f.length) onFiles(multiple ? f : f.slice(0, 1)); }}
    >
      {children ?? <p className="font-semibold">Glissez vos fichiers ici</p>}
      <button type="button" className="cc-btn cc-btn-sm" onClick={() => input.current?.click()}>Choisir des fichiers</button>
      <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) onFiles(f); e.target.value = ""; }} />
    </div>
  );
}

/** Notes 1 à 5 (étoiles accessibles). */
export function Stars({ value, onChange, label }: { value: number | null; onChange?: (v: number) => void; label: string }) {
  return (
    <span role={onChange ? "radiogroup" : undefined} aria-label={label} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} sur 5`} onClick={() => onChange(n)}
            className={`text-lg leading-none ${value != null && n <= value ? "text-apricot" : "text-ink/20"} hover:text-apricot-deep`}>★</button>
        ) : (
          <span key={n} aria-hidden className={`text-base leading-none ${value != null && n <= value ? "text-apricot" : "text-ink/15"}`}>★</span>
        )
      ))}
      {!onChange && <span className="sr-only">{value ?? "non noté"} sur 5</span>}
    </span>
  );
}

/** Fil de commentaires sur un objet (aventure, recette, essai, commande…). */
export function Comments({ type, id, compact }: { type: string; id: string; compact?: boolean }) {
  const { data, setData } = useLoad<{ comments: Any[] }>(`/api/admin/comments?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`, 15000);
  const [text, setText] = useState("");
  const toast = useToast();
  const actor = useActor();
  return (
    <div className="space-y-3">
      {!compact && <h3 className="font-bold">Commentaires</h3>}
      <ul className="space-y-2.5">
        {data?.comments.map((c) => (
          <li key={c.id} className="rounded-xl bg-cream/70 px-3.5 py-2.5">
            <p className="flex items-center justify-between gap-2 text-xs text-ink-soft">
              <span><Avatar name={c.userName} /> <strong className="text-ink">{c.userName}</strong> · {ago(c.createdAt)}</span>
              {(c.userId === actor?.id || actor?.role === "owner") && (
                <button type="button" className="hover:text-danger" aria-label="Supprimer le commentaire" onClick={async () => {
                  await api(`/api/admin/comments/${c.id}`, { method: "DELETE" });
                  setData({ comments: data.comments.filter((x) => x.id !== c.id) });
                }}>✕</button>
              )}
            </p>
            <p className="mt-1 whitespace-pre-line">{c.body}</p>
          </li>
        ))}
        {data?.comments.length === 0 && <li className="text-sm text-ink-soft">Aucun commentaire.</li>}
      </ul>
      <form className="flex gap-2" onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        try {
          setData(await api(`/api/admin/comments`, { body: { type, id, body: text } }));
          setText("");
        } catch (err) {
          toast(`Commentaire refusé (${errorCode(err)})`, "error");
        }
      }}>
        <input className="cc-input" placeholder="Ajouter un commentaire…" value={text} onChange={(e) => setText(e.target.value)} aria-label="Nouveau commentaire" />
        <button type="submit" className="cc-btn cc-btn-dark">Envoyer</button>
      </form>
    </div>
  );
}

/** Historique des actions sur un objet (ou global). */
export function Activity({ type, id, limit = 30 }: { type?: string; id?: string; limit?: number }) {
  const q = new URLSearchParams({ limit: String(limit) });
  if (type) q.set("type", type);
  if (id) q.set("id", id);
  const { data } = useLoad<{ entries: Any[] }>(`/api/admin/audit?${q}`, 20000);
  return (
    <ul className="space-y-2">
      {data?.entries.map((e) => (
        <li key={e.id} className="flex gap-2.5 text-[0.86rem]">
          <Avatar name={e.userName} />
          <p className="min-w-0"><strong>{e.userName}</strong> <span className="text-ink-soft">— {e.summary}</span><span className="block text-xs text-ink-soft">{when(e.createdAt)}</span></p>
        </li>
      ))}
      {data?.entries.length === 0 && <li className="text-sm text-ink-soft">Aucune action enregistrée.</li>}
    </ul>
  );
}

export function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  const hue = [...name].reduce((h, c) => h + c.charCodeAt(0), 0) % 4;
  const bg = ["bg-apricot text-ink", "bg-ink text-cream", "bg-success text-white", "bg-night-soft text-cream"][hue];
  return <span aria-hidden className={`inline-flex h-6 w-6 flex-none items-center justify-center rounded-full text-[0.62rem] font-extrabold ${bg}`}>{initials}</span>;
}

/** Petite icône de navigation (traits arrondis, sans pictogramme « IA »). */
const ICONS: Record<string, React.ReactNode> = {
  dashboard: <><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>,
  orders: <><path d="M6 3h12l2 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7z" /><path d="M4 7h16M9 11h6" /></>,
  production: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 9h18M7 5l2 4M12 5l2 4M17 5l2 4" /></>,
  studio: <><path d="M4 20l4-1 11-11-3-3L5 16z" /><path d="M14 6l3 3" /></>,
  lab: <><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3" /><path d="M7.5 15h9" /></>,
  finance: <><path d="M4 19V5M4 19h16" /><path d="M8 15l3-4 3 2 5-6" /></>,
  marketing: <><path d="M4 10v4l10 5V5z" /><path d="M14 8a4 4 0 0 1 0 8M4 14l2 6h3l-1-5" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
};
export function NavIcon({ name }: { name: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}
