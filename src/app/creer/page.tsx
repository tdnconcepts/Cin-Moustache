import type { Metadata } from "next";
import { CreateWizard } from "@/components/flow/CreateWizard";
import { getMessages } from "@/i18n";

export const metadata: Metadata = { title: getMessages().create.meta.title, robots: { index: false } };

export default function CreatePage() {
  return <CreateWizard />;
}
