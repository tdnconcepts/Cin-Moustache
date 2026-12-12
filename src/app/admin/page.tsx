import type { Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import { AdminLogin } from "@/components/admin/AdminLogin";
import { ControlCenter } from "@/components/admin/ControlCenter";
import { adminReachable, countUsers, currentActor } from "@/server/auth";

export const metadata: Metadata = { title: "Centre de contrôle — MyPetMovie", robots: { index: false, follow: false } };

/** Espace interne, séparé du site public. L'accès est vérifié ici ET sur chaque route de l'API d'administration. */
export default function AdminPage() {
  return (
    <Suspense fallback={<p className="p-10 text-center font-semibold">Chargement…</p>}>
      <Gate />
    </Suspense>
  );
}

async function Gate() {
  // Lit les en-têtes et les cookies : rendu à chaque requête, jamais pré-rendu.
  if (!adminReachable(await headers())) return <Blocked />;
  const actor = await currentActor();
  if (actor) return <ControlCenter actor={actor} />;
  return <AdminLogin setupNeeded={countUsers() === 0} />;
}

function Blocked() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-night p-6 text-cream">
      <div className="max-w-md text-center">
        <p className="text-sm font-bold uppercase tracking-[0.14em] text-apricot">MyPetMovie</p>
        <h1 className="mt-2 font-display text-[1.8rem] font-semibold">Accès réservé</h1>
        <p className="mt-3 text-cream/75">Le centre de contrôle n&apos;est pas accessible depuis cette adresse.</p>
      </div>
    </main>
  );
}
