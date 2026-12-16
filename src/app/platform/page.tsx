import { AccessLog } from "@/components/platform/AccessLog";
import { AccountControls } from "@/components/platform/AccountControls";
import { AccountDetailBody } from "@/components/platform/AccountDetailBody";
import { AccountDrawer } from "@/components/platform/AccountDrawer";
import { AccountsView } from "@/components/platform/AccountsView";
import { AgenciesView } from "@/components/platform/AgenciesView";
import { HealthView } from "@/components/platform/HealthView";
import { KpiStrip } from "@/components/platform/KpiStrip";
import { AccountFilters, AccountPager, PlatformTabs } from "@/components/platform/PlatformNav";
import { SubscriptionsView } from "@/components/platform/SubscriptionsView";
import { logPlatformView, requirePlatformAdmin } from "@/lib/platform/access";
import { accountsHref, parseAccountQuery, queryAccounts, showingLabel } from "@/lib/platform/accountQuery";
import type { AccountQuery } from "@/lib/platform/accountQuery";
import { accountCounts, buildAccounts, overview, parseTab } from "@/lib/platform/accounts";
import type { PlatformTab } from "@/lib/platform/accounts";
import { loadAccessLog, loadAccountDetail, loadAgencies } from "@/lib/platform/detailQueries";
import { loadHealth, loadLastInboundAt, loadSources, loadSubscriptions } from "@/lib/platform/queries";

export const dynamic = "force-dynamic";

/** Known words only, for the audit line: what was typed into the search is recorded as yes or no, never the text. */
const auditDetails = (tab: PlatformTab, q: AccountQuery): string =>
  tab === "accounts"
    ? [`tab=${tab}`, `show=${q.show}`, `plan=${q.plan}`, `activity=${q.activity}`, `sort=${q.sort}`, `search=${q.q ? "yes" : "no"}`, `page=${q.page}`, ...(q.account ? [`account=${q.account}`] : [])].join("; ")
    : `tab=${tab}`;

/** /platform: the KPI strip, then Accounts, Subscriptions, Agencies or System health. Read-only, and every view is audited. */
export default async function PlatformPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const admin = await requirePlatformAdmin();
  const tab = parseTab(searchParams.tab);
  const query = parseAccountQuery(searchParams);
  await logPlatformView(admin, auditDetails(tab, query));

  const now = new Date();
  const [sources, lastInboundAt, detail] = await Promise.all([loadSources(), loadLastInboundAt(), tab === "accounts" && query.account ? loadAccountDetail(query.account) : null]);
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
          <AccountsView accounts={result.rows} now={now} query={query} />
          {result.pageCount > 1 && <AccountPager query={query} result={result} />}
          {detail && (
            <AccountDrawer title={detail.name} description={detail.email} closeHref={accountsHref(query, { account: "" })}>
              <AccountDetailBody detail={detail} now={now} />
            </AccountDrawer>
          )}
        </div>
      )}
      {tab === "subscriptions" && <SubscriptionsView rows={await loadSubscriptions()} now={now} />}
      {tab === "agencies" && <AgenciesView agencies={await loadAgencies()} now={now} />}
      {tab === "health" && (
        <div className="space-y-4">
          <HealthView health={await loadHealth()} now={now} />
          <AccessLog rows={await loadAccessLog()} now={now} />
        </div>
      )}
    </div>
  );
}
