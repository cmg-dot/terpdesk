import { AccountsView } from "@/components/platform/AccountsView";
import { HealthView } from "@/components/platform/HealthView";
import { KpiStrip } from "@/components/platform/KpiStrip";
import { AccountFilters, PlatformTabs } from "@/components/platform/PlatformNav";
import { SubscriptionsView } from "@/components/platform/SubscriptionsView";
import { logPlatformView, requirePlatformAdmin } from "@/lib/platform/access";
import { accountCounts, buildAccounts, filterAccounts, overview, parseFilter, parseTab } from "@/lib/platform/accounts";
import { loadHealth, loadLastInboundAt, loadSources, loadSubscriptions } from "@/lib/platform/queries";

export const dynamic = "force-dynamic";

/** /platform: the KPI strip, then Accounts, Subscriptions or System health. Read-only, and every view is audited. */
export default async function PlatformPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const admin = await requirePlatformAdmin();
  const tab = parseTab(searchParams.tab);
  const filter = parseFilter(searchParams.show);
  await logPlatformView(admin, tab === "accounts" ? `tab=${tab}; show=${filter}` : `tab=${tab}`);

  const now = new Date();
  const [sources, lastInboundAt] = await Promise.all([loadSources(), loadLastInboundAt()]);
  const accounts = buildAccounts(sources);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink)]">Platform</h1>
        <p className="mt-1 text-[14px] text-[var(--sage)]">Accounts, subscriptions and system health. Account details only, never job content.</p>
      </div>
      <KpiStrip kpis={overview(sources, lastInboundAt, now)} now={now} presenceNote={sources.presence.size === 0} />
      <PlatformTabs tab={tab} />
      {tab === "accounts" && (
        <div className="space-y-4">
          <AccountFilters filter={filter} counts={accountCounts(accounts)} />
          <AccountsView accounts={filterAccounts(accounts, filter)} now={now} />
        </div>
      )}
      {tab === "subscriptions" && <SubscriptionsView rows={await loadSubscriptions()} now={now} />}
      {tab === "health" && <HealthView health={await loadHealth()} now={now} />}
    </div>
  );
}
