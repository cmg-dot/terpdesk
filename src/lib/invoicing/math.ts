import { ceilToStep, minutesAmount, sumCents } from "@/lib/billing/money";
import { TERMS_DAYS } from "@/lib/invoicing/limits";
import type { PaymentTerms } from "@/lib/invoicing/limits";
import { workedMinutes } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";

/**
 * Invoice arithmetic. Pure. Money is whole US cents and mileage is exact integer arithmetic (the rate in tenths of a cent), so a line
 * is always a whole number of cents and a total is the plain sum of its lines: what is printed always adds up.
 */

/** A payer's terms for pricing a job. */
export interface RateTerms {
  hourlyCents: number;
  /** Billed time is never less than this (0 = none). */
  minimumMinutes: number;
  /** Billed time is rounded up to a multiple of this. */
  roundingMinutes: number;
  /** Tenths of a cent per mile (725 = 72.5 cents); 0 = no mileage billed. */
  mileageRateTenths: number;
}

export interface LineAmounts {
  workedMinutes: number;
  billedMinutes: number;
  serviceCents: number;
  countedMilesTenths: number;
  mileageCents: number;
  amountCents: number;
}

/** The minimum first, then rounded up to the step; no time worked bills nothing (the minimum is for service that happened). */
export function billedMinutes(worked: number, t: Pick<RateTerms, "minimumMinutes" | "roundingMinutes">): number {
  const minutes = Math.max(0, Math.round(worked));
  return minutes === 0 ? 0 : ceilToStep(Math.max(minutes, t.minimumMinutes), t.roundingMinutes);
}

/** Miles (in tenths) at a rate (in tenths of a cent per mile) to the cent, a half rounding up. Integers only. */
export function mileageCents(milesTenths: number, rateTenths: number): number {
  if (milesTenths <= 0 || rateTenths <= 0) return 0;
  // miles = t / 10, rate in cents = r / 10, so cents = t * r / 100; half up is floor((2tr + 100) / 200).
  return Math.floor((2 * milesTenths * rateTenths + 100) / 200);
}

/** What a job of `worked` minutes and `milesTenths` counted miles is worth under a payer's terms (worked must be at least 1). */
export function amountsFor(worked: number, milesTenths: number, t: RateTerms): LineAmounts {
  const billed = billedMinutes(worked, t);
  const serviceCents = minutesAmount(billed, t.hourlyCents);
  const mileage = mileageCents(milesTenths, t.mileageRateTenths);
  return { workedMinutes: worked, billedMinutes: billed, serviceCents, countedMilesTenths: milesTenths, mileageCents: mileage, amountCents: serviceCents + mileage };
}

type PricedJob = Pick<PersonalJobView, "startsAt" | "endsAt" | "breakMinutes" | "countedMiles">;

/** What one job is worth under a payer's terms; null when it has no worked time (it cannot be invoiced). */
export function lineAmounts(job: PricedJob, t: RateTerms): LineAmounts | null {
  const worked = workedMinutes(job.startsAt, job.endsAt, job.breakMinutes);
  if (worked <= 0) return null;
  return amountsFor(worked, job.countedMiles === null ? 0 : Math.round(job.countedMiles * 10), t);
}

export function totalsOf(lines: readonly LineAmounts[]): { serviceCents: number; mileageCents: number; totalCents: number } {
  const serviceCents = sumCents(lines.map((l) => l.serviceCents));
  const mileage = sumCents(lines.map((l) => l.mileageCents));
  return { serviceCents, mileageCents: mileage, totalCents: serviceCents + mileage };
}

/** "INV-0001": at least four digits. */
export const formatInvoiceNumber = (n: number): string => `INV-${String(n).padStart(4, "0")}`;

/** The invoice date plus the terms' days, as calendar days (yyyy-MM-dd in, yyyy-MM-dd out; no time zone is involved). */
export function dueDateOf(invoiceDate: string, terms: PaymentTerms): string {
  const [y, m, d] = invoiceDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + TERMS_DAYS[terms])).toISOString().slice(0, 10);
}
