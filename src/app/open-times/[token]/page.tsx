import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OpenTimesView } from "@/components/share/OpenTimesView";
import { loadSharePage } from "@/lib/availabilityShare/page";

/**
 * An interpreter's shared open times. Public on purpose (the secret in the address is the credential), so it is outside the
 * middleware's protected paths and guards itself in lib/availabilityShare/page.ts. Read fresh each time, never indexed, sent no Referer.
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Open times | terpDESK",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function OpenTimesPage({ params }: { params: { token: string } }) {
  const result = await loadSharePage(params.token);
  if (result.kind === "missing") notFound();
  return <OpenTimesView result={result} />;
}
