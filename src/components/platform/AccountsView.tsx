import Link from "next/link";
import { Check, Minus } from "lucide-react";
import { accountsHref } from "@/lib/platform/accountQuery";
import type { AccountQuery } from "@/lib/platform/accountQuery";
import type { Account } from "@/lib/platform/accounts";
import { presenceOf } from "@/lib/platform/accounts";
import { relativeTime } from "@/lib/notificationView";
import { KindPill, Presence, ProPill } from "@/components/platform/ui";

/** The account's name opens its detail drawer; the link's hit area covers the whole row or card. */
const OPEN_LINK = "block truncate font-medium text-gray-900 after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-[var(--forest)]";

const signIn = (a: Account, now: Date) => (a.lastSignInAt ? relativeTime(a.lastSignInAt.toISOString(), now) : a.kind === "email_only" ? "No login" : "Not recorded");
const jobs = (a: Account) => (a.offered === null ? "" : `${a.offered} offered · ${a.booked} booked`);

function TwoStep({ on }: { on: boolean | null }) {
  if (on === null) return <span className="text-[13px] text-gray-600">No login</span>;
  return on ? (
    <span className="inline-flex items-center gap-1 text-[13px] font-medium text-emerald-700">
      <Check aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.5} />
      On
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[13px] text-gray-600">
      <Minus aria-hidden="true" className="h-3.5 w-3.5" />
      Off
    </span>
  );
}

/** Accounts: a table on wide screens, a card per account on phones. Account metadata and job counts only. */
export function AccountsView({ accounts, now, query }: { accounts: Account[]; now: Date; query: AccountQuery }) {
  const open = (a: Account) => accountsHref(query, { account: a.key });
  if (accounts.length === 0) return <p className="rounded-2xl border border-gray-200 bg-white px-5 py-8 text-center text-sm text-gray-600">No accounts in this view.</p>;
  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl border border-gray-200 bg-white md:block">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs text-gray-600">
            <tr>
              {["Account", "Type", "Activity", "Last sign-in", "2-step", "Pro", "Jobs"].map((h) => (
                <th key={h} scope="col" className="px-4 py-2.5 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {accounts.map((a) => (
              <tr key={a.key} className="relative align-middle transition-colors hover:bg-gray-50 focus-within:bg-gray-50">
                <td className="max-w-[260px] px-4 py-3">
                  <Link href={open(a)} scroll={false} className={OPEN_LINK}>{a.name}</Link>
                  <p className="truncate text-gray-600">{a.email}</p>
                </td>
                <td className="px-4 py-3"><KindPill kind={a.kind} /></td>
                <td className="px-4 py-3"><Presence {...presenceOf(a.lastSeenAt, now)} /></td>
                <td className="whitespace-nowrap px-4 py-3 text-gray-700">{signIn(a, now)}</td>
                <td className="px-4 py-3"><TwoStep on={a.twoStep} /></td>
                <td className="px-4 py-3">{a.pro ? <ProPill label={a.pro} /> : <span className="text-gray-600">n/a</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 tabular-nums text-gray-700">{jobs(a) || <span className="text-gray-600">n/a</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden">
        {accounts.map((a) => (
          <li key={a.key} className="relative rounded-2xl border border-gray-200 bg-white p-4 transition-colors hover:border-gray-300">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={open(a)} scroll={false} className={`${OPEN_LINK} text-sm`}>{a.name}</Link>
                <p className="truncate text-[13px] text-gray-600">{a.email}</p>
              </div>
              <KindPill kind={a.kind} />
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[13px]">
              <div>
                <dt className="text-xs text-gray-600">Activity</dt>
                <dd><Presence {...presenceOf(a.lastSeenAt, now)} /></dd>
              </div>
              <div>
                <dt className="text-xs text-gray-600">Last sign-in</dt>
                <dd className="text-gray-700">{signIn(a, now)}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-600">2-step</dt>
                <dd><TwoStep on={a.twoStep} /></dd>
              </div>
              {a.pro && (
                <div>
                  <dt className="text-xs text-gray-600">Pro</dt>
                  <dd><ProPill label={a.pro} /></dd>
                </div>
              )}
              {a.offered !== null && (
                <div className="col-span-2">
                  <dt className="text-xs text-gray-600">Jobs</dt>
                  <dd className="tabular-nums text-gray-700">{jobs(a)}</dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
