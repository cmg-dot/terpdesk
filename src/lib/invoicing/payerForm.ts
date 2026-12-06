import { centsToInput } from "@/lib/billing/money";
import type { PayerView } from "@/lib/invoicing/types";
import type { PayerInput } from "@/lib/validation/invoicing";

/** A saved payer as the payer form holds it (text), so editing starts from what is stored. Pure. */
export function payerFormValues(p: PayerView): PayerInput {
  const dollars = p.mileageRateTenths === 0 ? "" : (p.mileageRateTenths / 1000).toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  return {
    name: p.name, address: p.address, reference: p.reference, hourlyRate: centsToInput(p.hourlyCents), minimumMinutes: String(p.minimumMinutes), roundingMinutes: String(p.roundingMinutes),
    mileageRate: dollars, terms: p.terms,
  };
}
