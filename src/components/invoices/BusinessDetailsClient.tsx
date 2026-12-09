"use client";

import { useRouter } from "next/navigation";
import { BusinessDetailsForm } from "@/components/invoices/BusinessDetailsForm";
import type { SettingsView } from "@/lib/invoicing/types";

/** The Business Details tab's browser half: the form, and a refresh of the server-rendered page after a save. */
export function BusinessDetailsClient({ settings, numberingStarted }: { settings: SettingsView | null; numberingStarted: boolean }) {
  const router = useRouter();
  return (
    <BusinessDetailsForm
      initial={{ businessName: settings?.businessName ?? "", address: settings?.address ?? "", contact: settings?.contact ?? "", paymentInstructions: settings?.paymentInstructions ?? "" }}
      nextNumber={settings?.nextNumber ?? 1}
      numberingStarted={numberingStarted}
      onSaved={() => router.refresh()}
    />
  );
}
