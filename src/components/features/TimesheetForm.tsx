"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { InterpreterSubmitForm } from "@/components/features/InterpreterSubmitForm";
import type { MileageLeg } from "@/components/features/InterpreterSubmitForm";
import { submitTimesheet } from "@/app/actions/submitTimesheet";
import { TimesheetSubmitted } from "@/components/features/TimesheetSubmitted";
import { formatHoursMinutes } from "@/lib/durationFormat";
import { useOnsiteSignoff } from "@/hooks/useOnsiteSignoff";
import { splitTimesheetError } from "@/lib/timesheetErrors";
import type { DateFieldErrors } from "@/lib/timesheetErrors";

interface TimesheetFormProps {
  token: string;
  defaultStart: string;
  defaultEnd: string;
  timeZoneLabel: string;
  isOdhh: boolean;
  travelEligible: boolean;
  odhhPortalUrl: string | null;
  /** The job needs the on-site contact's printed name and signature too (the server checks this again on submit). */
  onsiteSignatureRequired: boolean;
}

const formatServiceTime = (start: string, end: string, breakMinutes: number): string => {
  // Both values are naive wall-clock strings, so their difference is the elapsed wall-clock time.
  const minutes = (new Date(end).getTime() - new Date(start).getTime()) / 60_000 - breakMinutes;
  if (!Number.isFinite(minutes) || minutes <= 0) return "-";
  return formatHoursMinutes(minutes);
};

/**
 * Zero-login wrapper around the shared service-time form. It owns state and submission only;
 * the inputs are the same component the logged-in portal uses.
 */
export const TimesheetForm = ({
  token,
  defaultStart,
  defaultEnd,
  timeZoneLabel,
  isOdhh,
  travelEligible,
  odhhPortalUrl,
  onsiteSignatureRequired,
}: TimesheetFormProps) => {
  const onsiteSignoff = useOnsiteSignoff();
  const [start, setStart] = useState(defaultStart);
  const [end, setEnd] = useState(defaultEnd);
  const [breakMinutes, setBreakMinutes] = useState("0");
  const [travelStart, setTravelStart] = useState("");
  const [travelEnd, setTravelEnd] = useState("");
  const [serviceCompleted, setServiceCompleted] = useState("yes");
  const [legs, setLegs] = useState<MileageLeg[]>([]);
  const [cancellationReason, setCancellationReason] = useState("");
  const [mileageNote, setMileageNote] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<DateFieldErrors>({});
  const [done, setDone] = useState(false);
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  const totalMileage = legs.reduce(
    (sum, leg) => sum + (parseFloat(String(leg.distance)) || 0) * (leg.type === "round_trip" ? 2 : 1),
    0,
  );
  const effectiveBreak = isOdhh ? 0 : Math.max(0, parseInt(breakMinutes, 10) || 0);

  const onSubmit = async () => {
    if (isPending) return;
    setError(null);
    setFieldErrors({});
    if (!signature) {
      setError("Please sign before submitting.");
      return;
    }
    if (isOdhh && serviceCompleted === "no" && !cancellationReason.trim()) {
      setError("Please give a reason the service was not completed.");
      return;
    }
    if (onsiteSignatureRequired && !onsiteSignoff.input) {
      setError("Please have the on-site contact print their name and sign before submitting.");
      return;
    }
    setIsPending(true);
    try {
      const result = await submitTimesheet({
        token,
        actualStartTime: start,
        actualEndTime: end,
        serviceNote: notes,
        mileageNote,
        legs: legs.map((leg) => ({
          fromLabel: leg.from,
          toLabel: leg.to,
          miles: parseFloat(String(leg.distance)) || 0,
          roundTrip: leg.type === "round_trip",
        })),
        signatureDataUrl: signature,
        ...(onsiteSignatureRequired ? { onsiteSignoff: onsiteSignoff.input } : {}),
        ...(isOdhh
          ? {
              ...(travelEligible ? { travelStartsAt: travelStart, travelEndsAt: travelEnd } : {}),
              serviceCompleted: serviceCompleted !== "no",
              cancellationReason: serviceCompleted === "no" ? cancellationReason : undefined,
            }
          : { breakMinutes: effectiveBreak }),
      });
      if (result.success) {
        setDone(true);
        // Re-render the page so the whole card becomes the success screen (not just this form area).
        router.refresh();
      }
      else {
        const split = splitTimesheetError(result.error);
        setFieldErrors(split.fieldErrors);
        setError(split.formError);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setIsPending(false);
    }
  };

  if (done) {
    return <TimesheetSubmitted />;
  }

  return (
    <div>
      <InterpreterSubmitForm
        compact
        isFutureAppointment={false}
        isSubmitting={isPending}
        isOdhh={isOdhh}
        travelEligible={travelEligible}
        timeZoneLabel={timeZoneLabel}
        odhhPortalUrl={odhhPortalUrl ?? ""}
        actualStart={start}
        actualEnd={end}
        onActualStartChange={(v) => {
          setStart(v);
          setFieldErrors({});
        }}
        onActualEndChange={(v) => {
          setEnd(v);
          setFieldErrors({});
        }}
        breakMinutes={breakMinutes}
        onBreakMinutesChange={setBreakMinutes}
        travelStart={travelStart}
        travelEnd={travelEnd}
        onTravelStartChange={(v) => {
          setTravelStart(v);
          setFieldErrors({});
        }}
        onTravelEndChange={(v) => {
          setTravelEnd(v);
          setFieldErrors({});
        }}
        serviceCompleted={serviceCompleted}
        onServiceCompletedChange={setServiceCompleted}
        cancellationReason={cancellationReason}
        onCancellationReasonChange={setCancellationReason}
        fieldErrors={fieldErrors}
        formError={error}
        serviceTimeHours={formatServiceTime(start, end, effectiveBreak)}
        mileageLegs={legs}
        totalMileage={totalMileage}
        onAddLeg={() =>
          setLegs((prev) => [...prev, { id: Date.now(), from: "", to: "", distance: "", type: "total" }])
        }
        onRemoveLeg={(id) => setLegs((prev) => prev.filter((leg) => leg.id !== id))}
        onUpdateLeg={(id, field, value) =>
          setLegs((prev) => prev.map((leg) => (leg.id === id ? { ...leg, [field]: value } : leg)))
        }
        mileageNote={mileageNote}
        onMileageNoteChange={setMileageNote}
        note={notes}
        onNoteChange={setNotes}
        hasSignature={Boolean(signature)}
        onSignatureChange={setSignature}
        onsite={
          onsiteSignatureRequired
            ? { printedName: onsiteSignoff.printedName, onPrintedNameChange: onsiteSignoff.setPrintedName, onSignatureChange: onsiteSignoff.setSignature, complete: onsiteSignoff.complete }
            : undefined
        }
        onSubmit={onSubmit}
        submitLabel="Submit Timesheet"
        submittingLabel="Submitting…"
      />
    </div>
  );
};
