import type { SettingsView } from "@/lib/invoicing/types";

/** First-time invoicing setup: what is done, from what is already saved. Nothing about it is stored. Pure. */

export interface SetupStep {
  id: "business" | "payer";
  title: string;
  hint: string;
  done: boolean;
}
export interface InvoicingSetup {
  steps: SetupStep[];
  doneCount: number;
  complete: boolean;
}

export function invoicingSetup(settings: SettingsView | null, activePayerCount: number): InvoicingSetup {
  // The same rule Mark sent applies: an invoice cannot be sent without a business name and address.
  const business = Boolean(settings?.businessName.trim() && settings.address.trim());
  const steps: SetupStep[] = [
    { id: "business", title: "Add your business details", hint: "Your business name and address are printed on every invoice.", done: business },
    { id: "payer", title: "Add a payer and its rate", hint: "A payer is the organization you bill, with the rate you charge it.", done: activePayerCount > 0 },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  return { steps, doneCount, complete: doneCount === steps.length };
}
