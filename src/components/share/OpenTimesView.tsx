import { formatInTimeZone } from "date-fns-tz";
import { BrandLockup } from "@/components/brand/BrandLockup";
import { formatMinute } from "@/lib/availabilitySummary";
import type { DaySpan } from "@/lib/availabilitySummary";
import type { SharePage } from "@/lib/availabilityShare/page";
import type { OpenDay, OpenTimes } from "@/lib/availabilityShare/publicView";

/** The page a share link's recipient sees. Display only: there is nothing to click, send or fill in. */

const MESSAGES = {
  limited: "This link has been opened too often. Try again later.",
  unavailable: "Open times are temporarily unavailable. Please try again soon.",
} as const;

export function OpenTimesFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[var(--canvas)] px-4 py-8 antialiased sm:py-12">
      <div className="mx-auto w-full max-w-xl space-y-6">
        <BrandLockup tone="onLight" markClassName="h-9 w-9" className="justify-center" />
        <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">{children}</section>
      </div>
    </main>
  );
}

const range = (span: DaySpan): string => (span.start <= 0 && span.end >= 1440 ? "All day" : `${formatMinute(span.start)} – ${formatMinute(span.end)}`);

function DayRow({ day, usualAbbr }: { day: OpenDay; usualAbbr: string }) {
  return (
    <div className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-4" data-open-day={day.date}>
      <dt className="shrink-0 text-[14px] font-medium text-[var(--ink)] sm:w-32">
        {day.label}
        {day.tzAbbr !== usualAbbr && <span className="ml-1 text-[12px] font-normal text-[var(--sage)]">({day.tzAbbr})</span>}
      </dt>
      <dd className="min-w-0 text-[14px]">
        {day.open.length === 0 ? (
          <span className="text-[var(--sage)]">No open times</span>
        ) : (
          <ul className="space-y-1">
            {day.open.map((span) => (
              <li key={span.start} className="text-[var(--ink)]">{range(span)}</li>
            ))}
          </ul>
        )}
      </dd>
    </div>
  );
}

function Times({ view }: { view: OpenTimes }) {
  const usualAbbr = view.days[0]?.tzAbbr ?? "";
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="break-words text-2xl font-semibold tracking-tight text-[var(--ink)]">{view.name}</h1>
        <p className="text-[14px] text-[var(--sage)]">{`Open times · ${view.zone} (${usualAbbr})`}</p>
        <p className="text-[13px] text-[var(--sage)]">{`This link expires ${formatInTimeZone(new Date(view.expiresAt), view.zone, "MMM d, yyyy")}.`}</p>
      </header>
      <dl className="divide-y divide-[var(--banner-edge)] border-t border-[var(--banner-edge)]">
        {view.days.map((day) => (
          <DayRow key={day.date} day={day} usualAbbr={usualAbbr} />
        ))}
      </dl>
    </div>
  );
}

export function OpenTimesView({ result }: { result: Exclude<SharePage, { kind: "missing" }> }) {
  return (
    <OpenTimesFrame>
      {result.kind === "ok" ? <Times view={result.view} /> : <p role="alert" className="text-[14px] text-[var(--ink)]">{MESSAGES[result.kind]}</p>}
    </OpenTimesFrame>
  );
}
