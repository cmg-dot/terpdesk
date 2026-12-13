import { ShieldCheck } from "lucide-react";
import { CONFIDENTIALITY_ZONE, periodRange, renewalCountdown } from "@/lib/confidentiality/rules";

interface Props {
  version: { title: string; body: string };
  signedAt: string | null;
  periodKey: string;
  now: Date;
}

const longDate = (at: Date, withTime: boolean): string =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "long", ...(withTime ? { timeStyle: "short" } : {}), timeZone: CONFIDENTIALITY_ZONE }).format(at);

/** Signed for this period: the receipt (when, which half-year, how long until it renews) and the signed text, read-only, below it. */
export function SignedAgreementReceipt({ version, signedAt, periodKey, now }: Props) {
  const renewal = renewalCountdown(now);
  return (
    <div className="space-y-6" data-agreement-signed="">
      <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <p className="text-[15px]">
            You signed <span className="font-semibold">{version.title}</span> for this period. Thank you.
          </p>
        </div>
        <dl className="mt-4 grid gap-3 text-[14px] sm:grid-cols-3">
          <div>
            <dt className="text-emerald-800">Signed</dt>
            <dd className="font-medium">{signedAt ? longDate(new Date(signedAt), true) : "This period"}</dd>
          </div>
          <div>
            <dt className="text-emerald-800">Period</dt>
            <dd className="font-medium">{periodRange(periodKey)}</dd>
          </div>
          <div>
            <dt className="text-emerald-800">Renews on {longDate(renewal.renewsOn, false)}</dt>
            <dd className="font-medium" data-renewal-countdown="">In {renewal.text}</dd>
          </div>
        </dl>
      </div>

      <section aria-labelledby="signed-agreement-title" className="rounded-2xl border border-gray-200 bg-white p-5 text-[15px] leading-relaxed text-gray-800">
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-[var(--sage)]">What you signed</p>
        <h2 id="signed-agreement-title" className="mb-3 text-lg font-semibold text-[var(--ink)]">{version.title}</h2>
        <div className="whitespace-pre-line">{version.body}</div>
      </section>
    </div>
  );
}
