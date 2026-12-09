"use client";

import { useId, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Lock } from "lucide-react";
import { PersonalJobForm } from "@/components/myWork/PersonalJobForm";
import { Reveal } from "@/components/myWork/Reveal";
import { SignoffSheet } from "@/components/myWork/SignoffSheet";
import { SignedOffToggle, SignoffDetails } from "@/components/myWork/SignoffStatus";
import { useProLocked } from "@/components/subscription/ProContext";
import { hoursLabel, personalJobDateTile, personalJobFormValues, personalJobWhen } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import { signoffBadge } from "@/lib/signoffs/rules";
import type { SignoffMeta } from "@/lib/signoffs/rules";

interface PersonalJobRowProps {
  job: PersonalJobView;
  /** True while the job has not ended yet (it carries an "Upcoming" tag). */
  upcoming?: boolean;
  /** True while this card shows its edit form (the form opens inside the card, so the list never has to be left). */
  editing?: boolean;
  /** "INV-0003", or "Draft", when the job is on a live invoice: it is then locked (the server refuses changes too). */
  invoicedLabel?: string;
  onEdit: (job: PersonalJobView) => void;
  onSaved: (job: PersonalJobView) => void;
  onCancelEdit: () => void;
  /** Resolves to an error message, or null when it was deleted. */
  onDelete: (job: PersonalJobView) => Promise<string | null>;
  /** The job's on-site sign-off, if it has one. */
  signoff?: SignoffMeta | null;
  /** The job has started, so a sign-off can be taken. */
  signable?: boolean;
  onSignoffChange?: (jobId: string, signoff: SignoffMeta | null) => void;
  /** The list's clock, for the "Ready for sign-off" window. */
  nowMs?: number;
}

const CHIP = "inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--banner-edge)] bg-[var(--canvas)] px-2.5 py-0.5 text-[12px] text-[var(--sage)]";
const BUTTON = "min-h-11 rounded-full px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] disabled:opacity-50 sm:min-h-9";
const LOCK = <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />;

/**
 * One personal job, in the style of a Website request card: the calendar block (month over day), the title (the label, else "Personal job")
 * with its state (Upcoming, Ready for sign-off, Signed off, invoiced), when it was, the pills, and one row of actions (Get sign-off first when
 * it applies, then Edit and a two-step Delete): to the right on a wide card, under the text on a narrow one. Edit opens the form inside the card.
 * A signed job shows a lock on what the sign-off fixed; its badge opens who signed and Remove.
 */
export function PersonalJobRow({ job, upcoming = false, editing = false, invoicedLabel, onEdit, onSaved, onCancelEdit, onDelete, signoff = null, signable = false, onSignoffChange, nowMs }: PersonalJobRowProps) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [showSigned, setShowSigned] = useState(false);
  const detailsId = useId();
  const card = useRef<HTMLDivElement>(null);
  const tile = personalJobDateTile(job);
  const locked = useProLocked();
  const badge = signoffBadge(job, { signed: Boolean(signoff), invoicedLabel, locked }, nowMs ?? Date.now());
  // Not on a job already on a sent or paid invoice: that invoice was frozen without it, so it could never print.
  const canGetSignoff = !signoff && signable && !locked && !editing && (!invoicedLabel || invoicedLabel === "Draft");
  const canEdit = !editing && !invoicedLabel;

  const remove = async () => {
    setDeleting(true);
    setError(null);
    const message = await onDelete(job);
    if (message) {
      setError(message);
      setDeleting(false);
      setConfirming(false);
    }
  };

  return (
    <div
      ref={card}
      data-personal-job={job.id}
      data-upcoming={upcoming ? "true" : "false"}
      data-editing={editing ? "true" : "false"}
      role="listitem"
      className="rounded-2xl border border-[var(--banner-edge)] bg-white p-4 transition-[box-shadow,transform] duration-200 hover:-translate-y-px hover:shadow-[0_10px_28px_-14px_rgb(var(--forest-rgb)_/_0.45)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:gap-4">
          <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--tint)] text-[var(--tint-ink)]" data-date-tile="">
            <span className="text-[10px] font-semibold uppercase leading-none tracking-wider">{tile.month}</span>
            <span className="mt-1 text-[20px] font-semibold leading-none">{tile.day}</span>
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="min-w-0 break-words text-[16px] font-semibold text-[var(--ink)]">{job.label || "Personal job"}</h3>
              {upcoming && <span className="inline-flex items-center rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--tint-ink)]">Upcoming</span>}
              {badge === "ready" && <span className="inline-flex items-center rounded-full border border-[var(--banner-edge)] bg-[var(--surface)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--ink)]">Ready for sign-off</span>}
              {signoff && <SignedOffToggle expanded={showSigned} controls={detailsId} onToggle={() => setShowSigned((v) => !v)} />}
              {invoicedLabel && <span data-invoiced={invoicedLabel} className="inline-flex items-center rounded-full border border-[var(--banner-edge)] bg-[var(--canvas)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--ink)]">{invoicedLabel === "Draft" ? "On a draft invoice" : `Invoiced ${invoicedLabel}`}</span>}
            </div>
            <p data-when="" className="mt-0.5 flex items-center gap-1 text-[13px] text-[var(--sage)]">
              {signoff && (
                <>
                  {LOCK}
                  <span className="sr-only">Locked: </span>
                </>
              )}
              {personalJobWhen(job)}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {job.setting && <span className={CHIP}>{signoff && LOCK}{job.setting}</span>}
              <span className="inline-flex items-center rounded-full bg-[var(--tint)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--tint-ink)]">{hoursLabel(job.workedMinutes)} worked</span>
              {job.breakMinutes > 0 && <span className={CHIP}>{signoff && LOCK}{job.breakMinutes} min break</span>}
              {job.countedMiles !== null && (
                <span className={CHIP}>
                  {job.countedMiles.toFixed(1)} mi counted{job.roundTrip && job.miles !== null ? ` (${job.miles.toFixed(1)} each way)` : ""}
                </span>
              )}
            </div>
          </div>
        </div>

        {(canEdit || canGetSignoff) && (
          <div data-job-actions="" className="flex shrink-0 flex-wrap items-center gap-2 pl-[4.25rem] sm:justify-end sm:pl-0">
            {confirming ? (
              <>
                <span className="text-[13px] text-[var(--sage)]">{signoff ? "Delete this job and its sign-off?" : "Delete this job?"}</span>
                <button type="button" onClick={remove} disabled={deleting} className={`${BUTTON} bg-red-600 text-white hover:bg-red-700`}>
                  {deleting ? "Deleting..." : "Yes, delete"}
                </button>
                <button type="button" onClick={() => setConfirming(false)} disabled={deleting} className={`${BUTTON} border border-[var(--banner-edge)] text-[var(--ink)] hover:bg-[var(--surface)]`}>
                  Keep
                </button>
              </>
            ) : (
              <>
                {canGetSignoff && (
                  <button type="button" onClick={() => setSigning(true)} className={`${BUTTON} bg-[var(--forest)] text-[var(--canvas)] hover:opacity-90`}>
                    Get sign-off
                  </button>
                )}
                {canEdit && !locked && (
                  <button type="button" onClick={() => onEdit(job)} className={`${BUTTON} border border-[var(--forest)] text-[var(--forest)] hover:bg-[var(--forest)] hover:text-[var(--canvas)]`}>
                    Edit
                  </button>
                )}
                {canEdit && (
                  <button type="button" onClick={() => setConfirming(true)} className={`${BUTTON} border border-[var(--banner-edge)] text-red-700 hover:bg-red-50`}>
                    Delete
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <AnimatePresence initial={false}>
        {signoff && showSigned && (
          <Reveal key="signed" className="pl-0 sm:pl-[4.25rem]">
            <SignoffDetails id={detailsId} signoff={signoff} jobId={job.id} invoicedLabel={invoicedLabel} onRemoved={() => onSignoffChange?.(job.id, null)} onError={setError} />
          </Reveal>
        )}
      </AnimatePresence>
      {signing && (
        <SignoffSheet
          job={job}
          onClose={() => setSigning(false)}
          // After a save, Get sign-off is gone and the Signed off badge has taken its place: focus goes there, not to the top of the page.
          returnFocus={() => card.current?.querySelector<HTMLElement>("button[aria-expanded]") ?? null}
          onSigned={(s) => {
            setSigning(false);
            onSignoffChange?.(job.id, s);
          }}
        />
      )}
      <AnimatePresence initial={false}>
        {editing && (
          <Reveal key="edit">
            <div className="mt-4 border-t border-[var(--banner-edge)] pt-4">
              <PersonalJobForm embedded idPrefix={`pj-edit-${job.id}`} editingId={job.id} initial={personalJobFormValues(job)} onSaved={onSaved} onCancel={onCancelEdit} />
            </div>
          </Reveal>
        )}
      </AnimatePresence>
      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
