import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { createT, getMessages } from "@/i18n";
import { currentYear, isSimulatedMode } from "@/server/public-data";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const t = createT(getMessages());
  return (
    <>
      <SiteHeader t={t} />
      <main id="contenu" className="flex-1">
        {children}
      </main>
      <SiteFooter t={t} year={await currentYear()} simulated={isSimulatedMode()} />
    </>
  );
}
