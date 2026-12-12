import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderExperience } from "@/components/flow/OrderExperience";
import { getMessages } from "@/i18n";

// Page privée (le lien contient le jeton d'accès) : jamais indexée, et le jeton n'est pas transmis aux autres sites.
export const metadata: Metadata = { title: getMessages().order.meta.title, robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function OrderPage() {
  // Le jeton vient de l'adresse : cette partie est rendue à la demande, d'où la frontière Suspense.
  return (
    <Suspense fallback={<p className="p-16 text-center text-lg font-semibold text-ink-soft">{getMessages().common.loading}</p>}>
      <OrderExperience />
    </Suspense>
  );
}
