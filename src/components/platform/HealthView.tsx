import type { Health } from "@/lib/platform/queries";
import { relativeTime } from "@/lib/notificationView";
import { Card, CountTable, humanize } from "@/components/platform/ui";

const ago = (d: Date | null, now: Date, none: string) => (d ? relativeTime(d.toISOString(), now) : none);

/** What the database records about email intake and Stripe. Counts, kinds, outcomes and sender domains only. */
export function HealthView({ health: h, now }: { health: Health; now: Date }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Inbound email" aside={`Last received ${ago(h.lastInboundAt, now, "never")} · last processed ${ago(h.lastProcessedAt, now, "never")}`}>
        <CountTable
          columns={["24h", "7d"]}
          rows={h.inboundByOutcome.map((r) => ({ label: humanize(r.label), values: [r.day, r.week] }))}
          empty="No email in the last 7 days."
        />
      </Card>
      <Card title="What arrived">
        <CountTable columns={["24h", "7d"]} rows={h.inboundByKind.map((r) => ({ label: humanize(r.label), values: [r.day, r.week] }))} empty="No email in the last 7 days." />
      </Card>
      <Card title="Senders" aside="By domain, last 7 days">
        <CountTable columns={["7d"]} rows={h.senderDomains.map((r) => ({ label: r.domain || "Unknown", values: [r.week] }))} empty="No senders in the last 7 days." />
      </Card>
      <Card title="State notices" aside="Last 7 days">
        <CountTable
          columns={["7d", "Unverified"]}
          rows={h.stateNotices.map((r) => ({ label: humanize(r.label), values: [r.week, r.unverified] }))}
          empty="No state notices in the last 7 days."
        />
      </Card>
      <Card title="Stripe" aside={`Last event ${ago(h.stripeLastEventAt, now, "never")} · ${h.stripeWeek} in 7 days`}>
        <CountTable columns={["7d"]} rows={h.stripeTypes.map((r) => ({ label: humanize(r.type), values: [r.week] }))} empty="No Stripe events in the last 7 days." />
      </Card>
    </div>
  );
}
