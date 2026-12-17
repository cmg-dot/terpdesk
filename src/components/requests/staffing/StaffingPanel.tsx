"use client";

import { useMemo } from "react";
import { ClientNameField } from "@/components/requests/staffing/ClientNameField";
import { PriorAuthField } from "@/components/requests/staffing/PriorAuthField";
import { BillingModifierField } from "@/components/requests/staffing/BillingModifierField";
import { ClientDobField } from "@/components/requests/staffing/ClientDobField";
import { OdhhPortalLinksRow, OdhhRebookBanner } from "@/components/requests/staffing/OdhhPortalLinks";
import type { OdhhIds } from "@/components/requests/staffing/OdhhPortalLinks";
import { OdhhConfirmControl } from "@/components/requests/staffing/OdhhConfirmControl";
import { ProviderOneField } from "@/components/requests/staffing/ProviderOneField";
import { PositionStaffing } from "@/components/requests/staffing/PositionStaffing";
import { RequestedInterpreterBadge } from "@/components/requests/staffing/RequestedInterpreterBadge";
import { DoNotBookBadge } from "@/components/requests/staffing/DoNotBookNotice";
import { InterpreterNotesField } from "@/components/requests/staffing/InterpreterNotesField";
import { OdhhHoursReceivedToggle } from "@/components/requests/staffing/OdhhHoursReceivedToggle";
import { MessageBookedBox } from "@/components/requests/MessageBookedBox";
import { ClientLookup } from "@/components/requests/staffing/ClientLookupPrompt";
import { ClientConflictsField } from "@/components/requests/staffing/ClientConflictsField";
import type { ClientBlock } from "@/lib/clientBlocks";
import type { Position, PositionView, StaffingActions, StaffingContext } from "@/components/requests/staffing/staffingTypes";
import { matchRequestedInterpreter } from "@/lib/clientRequested";
import type { BillingModifier } from "@/lib/validation/billingFields";

interface Props {
  /** One view per active position, in position order (1 to 10). */
  positions: PositionView[];
  ctx: StaffingContext;
  actions: StaffingActions;
  /** The interpreter the state's form asked for by name (intake.requestedInterpreter), when it did. */
  requestedInterpreter?: string | null;
  /** The whole roster, to find that person. */
  fullRoster: { id: string; name: string }[];
  /** The client's name saved on the job (agency-only), and what to do once a new one is saved. */
  clientName: string;
  onClientSaved: (clientName: string) => void;
  /** The prior-authorization number saved on the job (agency-only), and what to do once a new one is saved. */
  priorAuth: string;
  onPriorAuthSaved: (priorAuth: string) => void;
  /** The client's date of birth (stored yyyy-MM-dd) and the billing modifier, both agency-only billing fields, and what to do once one is saved. */
  clientDob: string;
  onClientDobSaved: (clientDob: string) => void;
  billingModifier: BillingModifier | "";
  onBillingModifierSaved: (modifier: BillingModifier | "") => void;
  /** The client's WA # saved on the job (agency-only), the number on the state's form when none is saved yet, and the save hook. */
  providerOne: string;
  providerOneSuggested: string;
  onProviderOneSaved: (providerOne: string) => void;
  /** A state job's SRN and access code, for the ODHH portal links (null on other jobs). */
  odhh: OdhhIds | null;
  /** The job's booking notes for its interpreters (lib/interpreterNotes.ts) and the save hook; omitted = the field is not shown. */
  interpreterNotes?: { value: string; onSaved: (text: string) => void };
  /** A state job: what to do once its ODHH portal confirmation is saved (ctx.odhhConfirmed holds the current answer). */
  onOdhhConfirmedSaved?: (confirmed: boolean) => void;
  /** A state job: whether staff marked the state's hours received, and the save hook; omitted = the switch is not shown. */
  hoursReceived?: { value: boolean; onSaved: (received: boolean) => void };
  /** This client's do-not-assign list (by the job's WA #) and how to reload it; omitted = not shown. */
  clientConflictList?: { hasWaNumber: boolean; blocks: ClientBlock[]; onChanged: () => void };
}

/**
 * Staffing and booking, in one place under the request form: who is booked in each position, and the controls to fill an open
 * one (send an offer, or book directly). When the state asked for a particular interpreter, that request sits above the controls
 * with a one-click way to choose them.
 */
export function StaffingPanel({ positions, ctx, actions, requestedInterpreter, fullRoster, clientName, onClientSaved, priorAuth, onPriorAuthSaved, clientDob, onClientDobSaved, billingModifier, onBillingModifierSaved, providerOne, providerOneSuggested, onProviderOneSaved, odhh, interpreterNotes, onOdhhConfirmedSaved, hoursReceived, clientConflictList }: Props) {
  const requested = requestedInterpreter?.trim() || null;
  // An exact full-name match, or a possible one from a first name alone (lib/clientRequested.ts).
  const match = useMemo(() => matchRequestedInterpreter(fullRoster, requested), [requested, fullRoster]);

  const alreadyBooked = Boolean(match && positions.some((p) => p.accepted?.interpreterId === match.id));
  // The first position that is still open to an offer: nobody booked, no offer out, and not paused by "Directly assign".
  const openPosition: Position | null = positions.find((p) => !p.accepted && !p.activeOffer && !p.offerLocked)?.posIdx ?? null;

  return (
    <div id="staffing" className="scroll-mt-24 bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 border border-gray-200/50 shadow-none mb-4">
      <h2 className="text-[18px] font-medium text-[var(--ink)] mb-4">Staffing</h2>
      <p className="text-sm text-[var(--sage)] mb-1">Pending offers do not reserve time.</p>
      <p className="text-sm text-[var(--sage)] mb-6">Back-to-back appointments are allowed. Travel time is not checked.</p>

      {odhh && positions.some((p) => p.needsReplacement) && <OdhhRebookBanner ids={odhh} />}

      {/* Billing order Josie works in: name, WA #, date of birth, PA #, modifier. */}
      <div className="mb-6 grid gap-4 md:grid-cols-2">
        <ClientNameField requestId={ctx.requestId} value={clientName} onSaved={onClientSaved} />
        <ProviderOneField requestId={ctx.requestId} value={providerOne} suggested={providerOneSuggested} onSaved={onProviderOneSaved} />
        <ClientDobField requestId={ctx.requestId} value={clientDob} onSaved={onClientDobSaved} />
        <PriorAuthField requestId={ctx.requestId} value={priorAuth} onSaved={onPriorAuthSaved} />
        <BillingModifierField requestId={ctx.requestId} value={billingModifier} onSaved={onBillingModifierSaved} />
      </div>

      {/* Same WA # as an earlier job: offer that job's name and date of birth (never overwrites without a click). */}
      <ClientLookup
        requestId={ctx.requestId}
        providerOne={providerOne}
        clientName={clientName}
        clientDob={clientDob}
        onFilled={(name, dob) => {
          onClientSaved(name);
          onClientDobSaved(dob);
        }}
      />
      {clientConflictList && (
        <ClientConflictsField requestId={ctx.requestId} hasWaNumber={clientConflictList.hasWaNumber} blocks={clientConflictList.blocks} roster={fullRoster} onChanged={clientConflictList.onChanged} />
      )}

      {odhh && <OdhhPortalLinksRow ids={odhh} />}

      {/* Someone is booked on a state job: confirm it on the ODHH portal, and record that it was done. */}
      {odhh && onOdhhConfirmedSaved && positions.some((p) => p.accepted) && (
        <OdhhConfirmControl requestId={ctx.requestId} srn={odhh.srn} confirmed={ctx.odhhConfirmed} onSaved={onOdhhConfirmedSaved} />
      )}

      {/* The state already has the hours: stop the interpreter's post-job "submit your hours" email. */}
      {odhh && hoursReceived && positions.some((p) => p.accepted) && (
        <OdhhHoursReceivedToggle requestId={ctx.requestId} received={hoursReceived.value} onSaved={hoursReceived.onSaved} />
      )}

      {interpreterNotes && <InterpreterNotesField requestId={ctx.requestId} value={interpreterNotes.value} onSaved={interpreterNotes.onSaved} />}

      {/* One message to everyone booked, in their Questions and messages (nothing when nobody is booked). */}
      <MessageBookedBox requestId={ctx.requestId} bookedCount={positions.filter((p) => p.accepted).length} />


      <DoNotBookBadge names={ctx.doNotBook} />

      {requested && (
        <RequestedInterpreterBadge
          requestedName={requested}
          match={match}
          alreadyBooked={alreadyBooked}
          openPosition={openPosition}
          showPosition={ctx.totalPositions > 1}
          openOrdinal={positions.find((p) => p.posIdx === openPosition)?.ordinal}
          onSelect={actions.setRecipient}
        />
      )}

      <div className="space-y-6">
        {positions.map((view) => (
          <PositionStaffing key={view.posIdx} view={view} ctx={ctx} actions={actions} />
        ))}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          data-add-slot
          onClick={actions.addSlot}
          disabled={Boolean(ctx.addBlockedReason) || ctx.slotBusy !== null}
          title={ctx.addBlockedReason ?? 'Add another interpreter position to this job'}
          className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-[var(--ink)] transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {ctx.slotBusy === 'add' ? 'Adding…' : '+ Add interpreter slot'}
        </button>
        <span className="text-xs text-[var(--sage)]">{positions.length} of {ctx.maxPositions} positions</span>
        {ctx.addBlockedReason && <span className="text-xs text-[var(--sage)]">{ctx.addBlockedReason}</span>}
      </div>
      {ctx.slotError && (
        <div role="alert" data-slot-error className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{ctx.slotError}</span>
          <button type="button" onClick={actions.clearSlotError} aria-label="Dismiss" className="text-red-700 hover:text-red-900 leading-none text-lg">&times;</button>
        </div>
      )}

      <div className="mt-6">
        <button type="button" onClick={actions.openAccess} className="text-sm font-medium text-[var(--forest)] hover:underline transition-colors">
          Manage access & virtual credentials →
        </button>
      </div>
    </div>
  );
}
