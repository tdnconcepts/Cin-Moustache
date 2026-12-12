import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { getMessages } from "@/i18n";

export const metadata: Metadata = { title: `${getMessages().legal.terms.title} — MyPetMovie` };

export default function Page() {
  return <LegalPage section="terms" />;
}
