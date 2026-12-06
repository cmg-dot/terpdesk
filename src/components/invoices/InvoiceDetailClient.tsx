"use client";

import { useRouter } from "next/navigation";
import { InvoiceDetailView } from "@/components/invoices/InvoiceDetailView";
import type { InvoiceDetail, SettingsView } from "@/lib/invoicing/types";

/** The invoice page's browser half: after a change it refreshes the server-rendered page, or goes back to the list once a draft is deleted. */
export function InvoiceDetailClient(props: { invoice: InvoiceDetail; settings: SettingsView | null; today: string }) {
  const router = useRouter();
  return <InvoiceDetailView {...props} onChanged={(what) => (what === "leave" ? router.push("/my-work/invoices") : router.refresh())} />;
}
