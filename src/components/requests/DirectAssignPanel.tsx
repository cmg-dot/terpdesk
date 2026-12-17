"use client";

import { useEffect, useRef, useState } from "react";
import { assignInterpreterDirectly } from "@/app/actions/assignInterpreterDirectly";
import { recordPastBooking } from "@/app/actions/recordPastBooking";
import type { InterpreterFitStatus } from "@/lib/interpreterFit";
import { InterpreterFitBadge } from "@/components/scheduling-ui";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import { ClientRequestedCheckbox } from "@/components/requests/staffing/ClientRequestedCheckbox";
import { DoNotBookWarning } from "@/components/requests/staffing/DoNotBookNotice";
import { ClientConflictWarning, clientConflictTag } from "@/components/requests/staffing/ClientConflictWarning";
import type { ClientConflicts } from "@/lib/clientConflict";
import { clientRequestedStart, doNotBookNameFor } from "@/lib/clientRequested";
import type { EmailOutcome } from "@/lib/timesheetEmail";
import type { JobPosition } from "@/lib/validation/directAssign";
import { EMPTY_STAFF_TRAVEL, StaffTravelField, staffTravelInput } from "@/components/requests/staffing/StaffTravelField";
import type { StaffTravelValue } from "@/components/requests/staffing/StaffTravelField";

export interface DirectAssignRosterEntry {
  id: string;
  name: string;
  email?: string;
}

/** The part of an offer this panel reads, to say how many will be closed. */
export interface DirectAssignOfferRef {
  status?: string;
  state?: string;
  positionIndex?: number;
}

export interface DirectAssignSuccess {
  status: string;
  positionIndex: JobPosition;
  interpreterName: string;
  withdrawnOffers: number;
  /** What happened to the booking-details email ("failed" = it could not be sent; staff can use "Resend details"; "not_sent" = a past job, on purpose). */
  email: EmailOutcome | "failed" | "not_sent";
}

interface DirectAssignPanelProps {
  jobId: string;
  positionIndex: JobPosition;
  /** Show "Position N" in the wording (team jobs only). */
  showPosition: boolean;
  /** The "N" shown in "Position N" (the position's place in the list); defaults to its number. */
  positionLabel?: number;
  roster: DirectAssignRosterEntry[];
  fits: Record<string, InterpreterFitStatus>;
  offers: ReadonlyArray<DirectAssignOfferRef>;
  onAssigned: (result: DirectAssignSuccess) => void | Promise<void>;
  /** Told whenever an interpreter is picked (true) or the choice is cleared (false), so the page can lock the offer form. */
  onEngagedChange?: (engaged: boolean) => void;
  /** Faded and disabled while the offer form is in use for this position. */
  lockedReason?: string;
  /** The interpreter the request asks for by name: an exact full-name match starts "Client requested" ticked (lib/clientRequested.ts). */
  requestedName?: string | null;
  /** The job's stored data: a person already marked "Client requested" starts ticked. */
  requestData?: unknown;
  /** Who the request asks NOT to book: picking them shows a warning, and assigning still works (lib/clientRequested.ts). */
  doNotBook?: string[];
  /** The job asks about travel time (ODHH in person or hybrid): staff may record the interpreter's answer. */
  travelEligible?: boolean;
  /** "past": the job has started or ended, and staff record who worked it ("Record past booking": no offer, no emails). */
  mode?: "direct" | "past";
  /** This job's client's do-not-assign list (warn-only): interpreterId -> reason. */
  clientConflicts?: ClientConflicts;
}

/** Only the fits worth a warning; "not provided" / "not shared" just mean the agency can't tell. */
const FIT_WARNINGS: Partial<Record<InterpreterFitStatus, string>> = {
  unavailable: "has a conflicting commitment at this time.",
  outside_hours: "is outside their usual working hours at this time.",
};

const pendingFor = (offers: ReadonlyArray<DirectAssignOfferRef>, position: JobPosition): number =>
  offers.filter((o) => (o.positionIndex ?? 1) === position && (o.status ?? o.state) === "pending").length;

/**
 * Agency override on Job Details: pick anyone on the roster and book them now, skipping the offer email, their
 * acceptance and their auto-book permission. Asks for one confirmation because it withdraws the pending offers
 * and emails the interpreter.
 */
export const DirectAssignPanel = ({ jobId, positionIndex, showPosition, positionLabel, roster, fits, offers, onAssigned, onEngagedChange, lockedReason, requestedName = null, requestData, doNotBook = [], travelEligible = false, mode = "direct", clientConflicts = {} }: DirectAssignPanelProps) => {
  const past = mode === "past";
  const [selectedId, setSelectedId] = useState("");
  const [travel, setTravel] = useState<StaffTravelValue>(EMPTY_STAFF_TRAVEL);
  // Staff's own tick or untick; null = the picked person's default. Reset whenever the person changes.
  const [clientRequestedChoice, setClientRequestedChoice] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [error, setError] = useState("");

  const locked = Boolean(lockedReason);
  const person = roster.find((r) => r.id === selectedId);
  const fitWarning = person ? FIT_WARNINGS[fits[person.id]] : undefined;
  const pending = pendingFor(offers, positionIndex);
  const where = showPosition ? ` ${past ? "in" : "to"} Position ${positionLabel ?? positionIndex}` : "";
  const clientRequested = clientRequestedChoice ?? clientRequestedStart(requestedName, person, requestData);
  const doNotBookName = doNotBookNameFor(roster, doNotBook, person?.id);

  const choose = (id: string) => {
    setSelectedId(id);
    setClientRequestedChoice(null);
    setTravel(EMPTY_STAFF_TRAVEL);
    setConfirming(false);
    setError("");
    onEngagedChange?.(Boolean(id));
  };

  // The offer form took over: drop any half-made choice here so the two can never both hold a recipient.
  const engagedCallback = useRef(onEngagedChange);
  engagedCallback.current = onEngagedChange;
  useEffect(() => {
    if (!locked) return;
    setSelectedId("");
    setConfirming(false);
    setError("");
    engagedCallback.current?.(false);
  }, [locked]);

  const assign = async () => {
    if (!person || assigning) return;
    setAssigning(true);
    setError("");
    try {
      const result = await (past ? recordPastBooking : assignInterpreterDirectly)({ jobId, interpreterId: person.id, positionIndex, clientRequested, travel: travelEligible ? staffTravelInput(travel) : undefined });
      if (!result.success) {
        setError(result.error);
        setConfirming(false);
        return;
      }
      setSelectedId("");
      setClientRequestedChoice(null);
      setTravel(EMPTY_STAFF_TRAVEL);
      setConfirming(false);
      onEngagedChange?.(false);
      await onAssigned(result);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setAssigning(false);
    }
  };

  return (
    <section
      className={`mt-6 rounded-xl border border-dashed border-gray-300 bg-white p-4 transition-opacity md:p-5 ${locked ? "opacity-50" : ""}`}
      aria-label={past ? "Record past booking" : "Directly assign interpreter"}
      aria-disabled={locked}
    >
      <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
      <h4 className="mb-1 text-sm font-semibold text-[var(--ink)]">{past ? "Record past booking" : "Directly assign interpreter"}</h4>
      {lockedReason && <p role="status" className="mb-3 text-xs font-medium text-gray-700">{lockedReason}</p>}
      {past ? (
        <p className="mb-4 text-xs leading-relaxed text-gray-600">
          This job has already started or ended. Record who worked it so hours, billing and state records can be entered. No offer is sent.
          No emails are sent; the interpreter sees the job in their app to report hours.
        </p>
      ) : (
      <p className="mb-4 text-xs leading-relaxed text-gray-600">
        Agency override. Books the interpreter right now: no offer, no waiting for them to accept, and no auto-book permission needed.
        Availability is not enforced. Any pending offers for {showPosition ? `Position ${positionLabel ?? positionIndex}` : "this job"} are withdrawn.
      </p>
      )}

      <SearchableSelect
        label="Interpreter"
        placeholder="Search by name or email"
        emptyText="No interpreters match your search."
        value={selectedId}
        onChange={choose}
        disabled={locked}
        options={roster.map((r) => ({ id: r.id, label: r.name, description: [r.email, clientConflictTag(clientConflicts, r.id)].filter(Boolean).join(' · ') || undefined, trailing: <InterpreterFitBadge fit={fits[r.id]} showIcon={false} /> }))}
      />
      {person && <ClientRequestedCheckbox checked={clientRequested} onChange={setClientRequestedChoice} />}
      {person && travelEligible && <StaffTravelField value={travel} onChange={setTravel} />}
      {doNotBookName && <DoNotBookWarning name={doNotBookName} />}
      {person && clientConflictTag(clientConflicts, person.id) && <ClientConflictWarning name={person.name} reason={clientConflicts[person.id] ?? null} />}
      {person && fitWarning && (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs leading-relaxed text-amber-900" role="status">
          <strong className="font-semibold">Heads up:</strong> {person.name} {fitWarning} Direct assignment books them anyway.
        </p>
      )}

      {error && <p role="alert" className="mt-3 text-sm font-medium text-red-700">{error}</p>}

      {confirming && person ? (
        <div role="alertdialog" aria-label={past ? "Confirm past booking" : "Confirm direct assignment"} className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-medium">{past ? `Record ${person.name}${where} as having worked this job?` : `Assign ${person.name}${where} now?`}</p>
          <p className="mt-1 text-xs leading-relaxed">
            {pending > 0 ? `${pending} pending offer${pending === 1 ? "" : "s"} will be withdrawn. ` : ""}
            {past ? `${person.name} is booked on this past job. No emails are sent.` : `${person.name} is booked immediately and emailed the booking details.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={assign} disabled={assigning} className="rounded-full bg-[var(--forest-bright)] px-5 py-2 text-sm font-medium text-white hover:bg-[var(--forest-bright-hover)] disabled:cursor-not-allowed disabled:opacity-60">
              {assigning ? (past ? "Recording…" : "Assigning…") : past ? "Yes, record booking" : "Yes, assign now"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={assigning} className="rounded-full border border-gray-300 bg-white px-5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          disabled={!person}
          className="mt-4 w-full rounded-full bg-[var(--forest-bright)] px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--forest-bright-hover)] disabled:cursor-not-allowed disabled:bg-[var(--sidebar-muted)] disabled:opacity-50 sm:w-auto"
        >
          {past ? "Record past booking" : "Assign directly"}
        </button>
      )}
      </fieldset>
    </section>
  );
};
