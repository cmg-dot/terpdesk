import { formatCents } from "@/lib/billing/money";
import type { SummarySources } from "@/lib/summary/load";
import type { PeriodFigures, SourceStatus } from "@/lib/summary/quarters";
import { setAsideCents } from "@/lib/summary/setAside";

export const OWN_ESTIMATE = "Your own estimate. Not tax advice.";

interface Props {
  title: string;
  subtitle: string;
  figures: PeriodFigures;
  /** Unset for the year card. */
  state?: "past" | "current" | "future";
  empty?: boolean;
  sources: SummarySources;
  /** The typed percentage, when one is set; `amountCents` overrides the computed amount (the year's is the sum of its quarters). */
  setAside: { basisPoints: number; shown: string; amountCents?: number | null } | null;
  strong?: boolean;
}

const why = (status: SourceStatus, notReady: string): string => (status === "not_ready" ? notReady : "Could not be loaded.");
const miles = (value: number | null, source: string): string => `${source} ${value === null ? "unavailable" : value.toFixed(1)}`;

/** One figure: the label on the left, the amount (or why it is missing) and a small line under it on the right. */
function Row({ name, label, value, note }: { name: string; label: string; value: string; note?: string }) {
  return (
    <div data-row={name} className="flex items-start justify-between gap-3">
      <p className="text-[13px] text-[var(--sage)]">{label}</p>
      <p className="text-right">
        <span className="block text-[15px] font-semibold tabular-nums text-[var(--ink)]">{value}</span>
        {note && <span className="block text-[12px] tabular-nums text-[var(--sage)]">{note}</span>}
      </p>
    </div>
  );
}

/** A quarter (or the year): what was collected, spent and driven, each with why when it could not be read, and the optional set-aside. */
export function PeriodCard({ title, subtitle, figures: f, state, empty = false, sources, setAside, strong = false }: Props) {
  const notStarted = state === "future" && empty;
  const setAsideAmount = setAside && f.incomeCents !== null ? (setAside.amountCents ?? setAsideCents(f.incomeCents, setAside.basisPoints)) : null;
  return (
    <section
      data-period={title}
      aria-label={`${title}, ${subtitle}`}
      className={`flex flex-col rounded-2xl border p-4 ${strong ? "border-[var(--forest)] bg-white" : "border-[var(--banner-edge)] bg-white"} ${state === "future" ? "opacity-80" : ""}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="text-[17px] font-semibold text-[var(--ink)]">{title}</h3>
        <span className="text-[13px] text-[var(--sage)]">{subtitle}</span>
        {state === "current" && <span className="ml-auto rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--tint-ink)]">This quarter</span>}
      </div>
      {notStarted ? (
        <p className="mt-4 text-[14px] text-[var(--sage)]">Not started</p>
      ) : (
        <div className="mt-3 space-y-3">
          <Row name="income" label="Collected from your invoices" value={f.incomeCents === null ? why(sources.invoices, "Invoices not set up yet") : formatCents(f.incomeCents)} note={f.incomeCents === null ? undefined : `${f.paidCount} paid`} />
          <Row name="expenses" label="Expenses logged" value={f.expenseCents === null ? why(sources.expenses, "Expenses not set up yet") : formatCents(f.expenseCents)} note={f.expenseCents === null ? undefined : `${f.expenseCount} logged`} />
          <Row
            name="miles"
            label="Counted miles"
            value={f.combinedMiles === null ? "Miles unavailable" : `${f.combinedMiles.toFixed(1)} mi`}
            note={`${miles(f.agencyMiles, "Agency")} · ${miles(f.personalMiles, "Personal")}`}
          />
          {setAside && setAsideAmount !== null && f.incomeCents !== null && (
            <div className="border-t border-[var(--banner-edge)] pt-3">
              <Row
                name="set-aside"
                label="Set aside"
                value={formatCents(setAsideAmount)}
                // The year's amount is the sum of its quarters (so the column adds up), which can differ by a cent from the percentage of the
                // year's income: it says what it is rather than print an equation that would not hold.
                note={setAside.amountCents === undefined ? `${setAside.shown}% of ${formatCents(f.incomeCents)} collected = ${formatCents(setAsideAmount)}` : `Sum of the four quarters at ${setAside.shown}%`}
              />
              <p className="mt-1 text-right text-[11px] text-[var(--sage)]">{OWN_ESTIMATE}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
