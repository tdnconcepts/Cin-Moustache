import "server-only";
import { db, newId, nowIso } from "../db";
import { env } from "../env";

/**
 * Abstraction d'envoi d'e-mails.
 * Le fournisseur fictif n'envoie rien : chaque message est rangé dans la table `emails`
 * (la « boîte d'envoi »), consultable dans /admin. Pour un vrai envoi (Resend, Brevo, SES...),
 * écrire un fournisseur avec la même méthode `send`.
 */

export interface OutgoingEmail {
  orderId: string | null;
  kind: "order_confirmation" | "video_ready" | "video_failed";
  to: string;
  subject: string;
  body: string;
  link?: string;
}

export interface EmailProvider {
  readonly id: string;
  readonly simulated: boolean;
  send(mail: OutgoingEmail): Promise<void>;
}

class MockEmailProvider implements EmailProvider {
  readonly id = "mock";
  readonly simulated = true;
  async send(mail: OutgoingEmail) {
    db()
      .prepare(
        "INSERT INTO emails (id, order_id, kind, to_email, subject, body, link, provider, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      )
      .run(newId(), mail.orderId, mail.kind, mail.to, mail.subject, mail.body, mail.link ?? null, this.id, nowIso());
  }
}

export function resolveEmailProvider(id: string = env.emailProvider): EmailProvider {
  if (id === "mock") return new MockEmailProvider();
  throw new Error(`Fournisseur d'e-mail inconnu : "${id}". Seul "mock" existe pour l'instant (EMAIL_PROVIDER).`);
}
