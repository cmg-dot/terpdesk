import { ArrowDown, Mail } from "lucide-react";
import { INTAKE } from "@/components/marketing/showcaseData";

/** Row 1's drawing: a forwarded request email, the draft it becomes, and who it is offered to. Invented data; initials only. */
export function IntakeVisual() {
  return (
    <div className="space-y-2.5">
      <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--sage)]"><Mail className="h-3.5 w-3.5" />{INTAKE.from}</p>
        <p className="mt-2 text-[14px] font-semibold text-[var(--ink)]">{INTAKE.subject}</p>
        <ul className="mt-1.5 space-y-0.5 text-[12px] text-[var(--tint-ink)]">{INTAKE.body.map((l) => <li key={l}>{l}</li>)}</ul>
      </div>
      <ArrowDown className="mx-auto h-4 w-4 text-[var(--forest)]" />
      <div className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--forest)]">{INTAKE.draftHeading}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
          {INTAKE.draft.map((d) => (
            <div key={d.label} className="contents">
              <dt className="text-[var(--sage)]">{d.label}</dt>
              <dd className={d.label === "Status" ? "font-semibold text-amber-900" : "font-medium text-[var(--ink)]"}>{d.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <ArrowDown className="mx-auto h-4 w-4 text-[var(--forest)]" />
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
        <p className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--forest)]">{INTAKE.offeredHeading}</p>
        {INTAKE.offeredTo.map((w) => <span key={w} className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--forest)] text-[10px] font-semibold text-white">{w}</span>)}
      </div>
    </div>
  );
}
