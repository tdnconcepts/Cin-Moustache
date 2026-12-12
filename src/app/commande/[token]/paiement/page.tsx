import type { Metadata } from "next";
import { Suspense } from "react";
import { Checkout } from "@/components/flow/Checkout";
import { getMessages } from "@/i18n";

export const metadata: Metadata = { title: getMessages().checkout.meta.title, robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function CheckoutPage() {
  // Le jeton vient de l'adresse : cette partie est rendue à la demande, d'où la frontière Suspense.
  return (
    <Suspense fallback={<p className="p-16 text-center text-lg font-semibold text-ink-soft">{getMessages().common.loading}</p>}>
      <Checkout />
    </Suspense>
  );
}
