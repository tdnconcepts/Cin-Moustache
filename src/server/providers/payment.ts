import "server-only";
import { newId } from "../db";
import { env } from "../env";
import type { PaymentMethod } from "@/lib/types";

/**
 * Abstraction de paiement.
 *
 * Aujourd'hui : un fournisseur fictif qui n'encaisse RIEN et ne reçoit aucune donnée de carte.
 * Demain (Stripe) : écrire `StripePaymentProvider` avec la même interface.
 *   - `charge()` créera un PaymentIntent (ou une session Checkout) et renverra "requires_action"
 *     avec le `clientSecret` ; Apple Pay / Google Pay / carte passent tous par le Payment Element.
 *   - la confirmation définitive arrivera par webhook, qui appellera `confirmPayment()` dans orders.ts.
 * Les données de carte ne transiteront jamais par notre serveur.
 */

export interface ChargeRequest {
  orderId: string;
  amountCents: number;
  currency: string;
  method: PaymentMethod;
  email: string;
  description: string;
  /** Réservé aux tests : demande au fournisseur fictif de refuser le paiement. */
  simulateDecline?: boolean;
}

export interface ChargeResult {
  providerPaymentId: string;
  status: "succeeded" | "declined" | "requires_action";
  /** Pour un vrai fournisseur : secret à transmettre au navigateur pour finaliser le paiement. */
  clientSecret?: string;
  declineCode?: string;
}

export interface PaymentProvider {
  readonly id: string;
  /** Vrai si aucun argent réel ne circule. */
  readonly test: boolean;
  charge(req: ChargeRequest): Promise<ChargeResult>;
}

class MockPaymentProvider implements PaymentProvider {
  readonly id = "mock";
  readonly test = true;
  async charge(req: ChargeRequest): Promise<ChargeResult> {
    await new Promise((r) => setTimeout(r, 900)); // petite latence réaliste
    const providerPaymentId = `mockpay_${newId()}`;
    if (req.simulateDecline) return { providerPaymentId, status: "declined", declineCode: "card_declined" };
    return { providerPaymentId, status: "succeeded" };
  }
}

export function resolvePaymentProvider(id: string = env.paymentProvider): PaymentProvider {
  if (id === "mock") return new MockPaymentProvider();
  throw new Error(`Fournisseur de paiement inconnu : "${id}". Seul "mock" existe pour l'instant (PAYMENT_PROVIDER).`);
}
