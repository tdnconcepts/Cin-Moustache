"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { OrderView } from "@/lib/types";

/** Charge la commande désignée par le jeton de l'URL et la rafraîchit tant qu'une génération est en cours. */
export function useOrder() {
  const { token } = useParams<{ token: string }>();
  const [order, setOrder] = useState<OrderView | null>(null);
  const [missing, setMissing] = useState(false);
  const base = `/api/orders/${token}`;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gone = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ order: OrderView }>(base);
      setOrder(r.order);
      return r.order;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        gone.current = true;
        setMissing(true);
      }
      return null;
    }
  }, [base]);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const o = await refresh();
      if (!alive) return;
      const pending = !o || o.status === "preview_pending" || o.status === "video_pending";
      // Tant que ça tourne, on redemande l'état régulièrement ; sinon on s'arrête.
      if (pending && !gone.current) timer.current = setTimeout(tick, o ? 1500 : 4000);
    };
    tick();
    return () => {
      alive = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refresh, order?.status]);

  return { token, base, order, setOrder, missing, refresh };
}

export function petNames(order: OrderView, fallback: string): string {
  const names = order.animals.map((a) => a.name.trim()).filter(Boolean);
  return names.length ? new Intl.ListFormat("fr", { type: "conjunction" }).format(names) : fallback;
}
