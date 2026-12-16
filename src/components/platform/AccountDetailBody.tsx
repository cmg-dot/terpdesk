import type { ReactNode } from "react";
import { ArrowUpRight, Check, Minus } from "lucide-react";
import { CopyButton } from "@/components/ui/CopyButton";
import { KindPill, Pill, Presence, ProPill } from "@/components/platform/ui";
import type { AccountDetail, RosterStatus } from "@/lib/platform/details";
import { formatDay, presenceOf } from "@/lib/platform/accounts";
import { CATEGORY_TONE, relativeTime } from "@/lib/notificationView";

const ROSTER_TONE: Record<RosterStatus, string> = {
  Approved: CATEGORY_TONE.booked,
  Pending: CATEGORY_TONE.attention,
  Archived: CATEGORY_TONE.system,
  Declined: CATEGORY_TONE.cancelled,
  Removed: CATEGORY_TONE.system,
};

/** A titled group. `list` groups are label / value rows (a description list); the Jobs tiles are not. */
function Section({ title, list = true, children }: { title: string; list?: boolean; children: ReactNode }) {
  return (
    <section className="border-t border-gray-200 pt-4 first:border-t-0 first:pt-0">
      <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-gray-600">{title}</h3>
      {list ? <dl className="space-y-2.5 text-[14px]">{children}</dl> : <div className="space-y-2 text-[14px]">{children}</div>}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-gray-600">{label}</dt>
      <dd className="min-w-0 text-right text-gray-900">{children}</dd>
    </div>
  );
}

const when = (d: Date | null, now: Date, none: string) => (d ? relativeTime(d.toISOString(), now) : none);

/** Everything the panel knows about one account: account metadata, statuses and counts. Never job content. */
export function AccountDetailBody({ detail: d, now }: { detail: AccountDetail; now: Date }) {
  const noLogin = d.kind === "email_only";
  return (
    <div className="space-y-5 pb-4" data-account-detail="">
      <Section title="Account">
        <Row label="Email">
          <span className="inline-flex max-w-full items-center gap-1">
            <span className="truncate">{d.email}</span>
            <CopyButton text={d.email} label="email" />
          </span>
        </Row>
        <Row label="Type"><KindPill kind={d.kind} /></Row>
        <Row label={noLogin ? "Added" : "Signed up"}>{formatDay(d.createdAt)}</Row>
        <Row label="Last sign-in">{noLogin ? "No login" : when(d.lastSignInAt, now, "Not recorded")}</Row>
        <Row label="Last seen">{noLogin ? "No login" : <Presence {...presenceOf(d.lastSeenAt, now)} />}</Row>
      </Section>

      <Section title="Security and roster">
        <Row label="2-step verification">
          {d.twoStep === null ? (
            "No login"
          ) : d.twoStep ? (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700"><Check aria-hidden="true" className="h-4 w-4" />On</span>
          ) : (
            <span className="inline-flex items-center gap-1 text-gray-700"><Minus aria-hidden="true" className="h-4 w-4" />Off</span>
          )}
        </Row>
        {d.kind === "agency" ? (
          <Row label="Agency roster">Staff login</Row>
        ) : d.roster.length === 0 ? (
          <Row label="Agency roster">Not on a roster</Row>
        ) : (
          d.roster.map((r, i) => (
            <Row key={`${r.agency}-${i}`} label={i === 0 ? "Agency roster" : ""}>
              <span className="inline-flex items-center gap-2">
                <span className="truncate">{r.agency}</span>
                <Pill tone={ROSTER_TONE[r.status]}>{r.status}</Pill>
              </span>
            </Row>
          ))
        )}
      </Section>

      {d.jobs && (
        <Section title="Jobs" list={false}>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["Offered", d.jobs.offered],
                ["Booked", d.jobs.booked],
                ["Completed", d.jobs.completed],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse rounded-xl border border-gray-200 bg-gray-50 px-3 py-2.5 text-center">
                <p className="text-xs text-gray-600">{label}</p>
                <p className="text-xl font-semibold tabular-nums text-gray-900">{value}</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-600">Completed counts jobs with hours submitted or approved.</p>
        </Section>
      )}

      {d.billing && (
        <Section title="Billing">
          <Row label="Interpreter Pro"><ProPill label={d.billing.label} /></Row>
          {d.billing.period && <Row label={d.billing.period}>{d.billing.periodEnd ? formatDay(d.billing.periodEnd) : "Not set"}</Row>}
          {d.billing.label !== "Free" && <Row label="Cancels at period end">{d.billing.cancelAtPeriodEnd ? "Yes" : "No"}</Row>}
          {d.billing.stripeUrl && (
            <div className="pt-1">
              <a
                href={d.billing.stripeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-gray-200 bg-white px-4 text-sm font-medium text-[var(--accent-text)] hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
              >
                Open in Stripe
                <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </div>
          )}
        </Section>
      )}
    </div>
  );
}
