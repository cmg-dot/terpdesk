import type { ReactNode } from "react";
import type { AccountKind, ProLabel } from "@/lib/platform/accounts";
import { CATEGORY_TONE } from "@/lib/notificationView";

/**
 * Small shared pieces of the platform panel. The pill colours are the bell's category badges (lib/notificationView.ts), already
 * checked at 4.5:1 in light and dark and carried by the generated dark sheet.
 */

export const KIND_LABEL: Record<AccountKind, string> = { agency: "Agency staff", registered: "Registered", email_only: "Email-only" };
const KIND_TONE: Record<AccountKind, string> = { agency: CATEGORY_TONE.system, registered: CATEGORY_TONE.offer, email_only: CATEGORY_TONE.attention };
const PRO_TONE: Record<ProLabel, string> = {
  Pro: CATEGORY_TONE.booked,
  Trial: CATEGORY_TONE.hours,
  Cancelling: CATEGORY_TONE.attention,
  "Past due": CATEGORY_TONE.cancelled,
  Ended: CATEGORY_TONE.system,
  Free: CATEGORY_TONE.system,
};

export function Pill({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>{children}</span>;
}

export const KindPill = ({ kind }: { kind: AccountKind }) => <Pill tone={KIND_TONE[kind]}>{KIND_LABEL[kind]}</Pill>;
export const ProPill = ({ label }: { label: ProLabel }) => <Pill tone={PRO_TONE[label]}>{label}</Pill>;

const DOT: Record<"online" | "active" | "idle" | "never", string> = { online: "bg-emerald-500", active: "bg-sky-500", idle: "bg-gray-400", never: "" };

export function Presence({ tone, label }: { tone: keyof typeof DOT; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] ${tone === "online" ? "font-medium text-gray-900" : "text-gray-600"}`}>
      {tone !== "never" && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT[tone]}`} />}
      {label}
    </span>
  );
}

export function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-[15px] font-semibold text-[var(--ink)]">{title}</h3>
        {aside && <span className="text-[13px] text-gray-600">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** "not_recognised" -> "Not recognised", "customer.subscription.updated" -> "Customer subscription updated". */
export function humanize(code: string): string {
  const words = code.replace(/[._]+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Unknown";
}

/** A short label / 24h / 7d table for the System health cards. */
export function CountTable({ rows, empty, columns }: { rows: { label: string; values: (number | string)[] }[]; empty: string; columns: string[] }) {
  if (rows.length === 0) return <p className="text-[13px] text-gray-600">{empty}</p>;
  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="text-left text-xs text-gray-600">
          <th scope="col" className="pb-2 font-medium">Type</th>
          {columns.map((c) => (
            <th key={c} scope="col" className="pb-2 text-right font-medium">{c}</th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-100">
        {rows.map((r) => (
          <tr key={r.label}>
            <td className="py-1.5 pr-3 text-gray-900">{r.label}</td>
            {r.values.map((v, i) => (
              <td key={i} className="py-1.5 text-right tabular-nums text-gray-700">{v}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
