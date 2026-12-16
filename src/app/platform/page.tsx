import { AccountControls } from "@/components/platform/AccountControls";
import { AccountsView } from "@/components/platform/AccountsView";
import { HealthView } from "@/components/platform/HealthView";
import { KpiStrip } from "@/components/platform/KpiStrip";
import { AccountFilters, AccountPager, PlatformTabs } from "@/components/platform/PlatformNav";
import { SubscriptionsView } from "@/components/platform/SubscriptionsView";
import { logPlatformView, requirePlatformAdmin } from "@/lib/platform/access";
import { parseAccountQuery, queryAccounts, showingLabel } from "@/lib/platform/accountQuery";
import { accountCounts, buildAccounts, overview, parseTab } from "@/lib/platform/accounts";
import { loadHealth, loadLastInboundAt, loadSources, loadSubscriptions } from "@/lib/platform/queries";

export const dynamic = "force-dynamic";

/** /platform: the KPI strip, then Accounts, Subscriptions or System health. Read-only, and every view is audited. */
export default async function PlatformPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const admin = await requirePlatformAdmin();
  const tab = parseTab(searchParams.tab);
  const query = parseAccountQuery(searchParams);
  // Only known words reach the audit log; what was typed into the search is recorded as yes or no, never the text.
  await logPlatformView(
    admin,
    tab === "accounts" ? `tab=${tab}; show=${query.show}; plan=${query.plan}; activity=${query.activity}; sort=${query.sort}; search=${query.q ? "yes" : "no"}; page=${query.page}` : `tab=${tab}`,
  );

  const now = new Date();
  const [sources, lastInboundAt] = await Promise.all([loadSources(), loadLastInboundAt()]);
  const accounts = buildAccounts(sources);
  const result = queryAccounts(accounts, query, now);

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
          <AccountFilters query={query} counts={accountCounts(accounts)} />
          <AccountControls query={query} />
          <p aria-live="polite" className="text-[13px] text-gray-600">{showingLabel(result)}</p>
          <AccountsView accounts={result.rows} now={now} />
          {result.pageCount > 1 && <AccountPager query={query} result={result} />}
        </div>
      )}
      {tab === "subscriptions" && <SubscriptionsView rows={await loadSubscriptions()} now={now} />}
      {tab === "health" && <HealthView health={await loadHealth()} now={now} />}
    </div>
  );
}
