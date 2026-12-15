"use client";

import { useCallback, useEffect, useState } from "react";
import { getConfidentialityAdmin, publishConfidentialityForm } from "@/app/actions/confidentiality";
import type { ConfidentialityAdmin } from "@/app/actions/confidentiality";

const formatWhen = (iso: string): string => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Los_Angeles" }).format(new Date(iso));

interface FormProps {
  initialTitle: string;
  initialBody: string;
  /** A text is already in force, so a new one waits for the next period unless "immediate" is ticked. */
  hasCurrent: boolean;
  onPublished: () => void;
}

/** Publish a new text: title, the full agreement, and whether everyone must sign it again now. Publishing asks once more first. */
export function AgreementPublishForm({ initialTitle, initialBody, hasCurrent, onPublished }: FormProps) {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [immediate, setImmediate] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const publish = async () => {
    setPending(true);
    setMessage(null);
    try {
      const result = await publishConfidentialityForm({ title, body, effect: immediate ? "immediate" : "next_cycle" });
      setMessage(result.success ? { ok: true, text: "Published." } : { ok: false, text: result.error });
      if (result.success) {
        setConfirming(false);
        onPublished();
      }
    } catch {
      setMessage({ ok: false, text: "We couldn't publish the agreement. Please try again." });
    } finally {
      setPending(false);
    }
  };

  const field = "block w-full rounded-xl border border-gray-300 px-4 py-2.5 text-[14px] text-[var(--ink)] focus:border-[var(--forest)] focus:outline-none focus:ring-2 focus:ring-[var(--forest)]/20";
  return (
    <div className="space-y-4" data-agreement-publish="">
      <div>
        <label htmlFor="agreement-title" className="mb-1.5 block text-sm font-medium text-[var(--ink)]">Title</label>
        <input id="agreement-title" type="text" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className={`${field} min-h-[44px]`} />
      </div>
      <div>
        <label htmlFor="agreement-body" className="mb-1.5 block text-sm font-medium text-[var(--ink)]">Agreement text</label>
        <textarea id="agreement-body" rows={14} maxLength={50000} value={body} onChange={(e) => setBody(e.target.value)} className={`${field} font-mono text-[13px] leading-relaxed`} />
      </div>
      <label className="flex min-h-[44px] cursor-pointer items-start gap-3">
        <input type="checkbox" checked={immediate} onChange={(e) => setImmediate(e.target.checked)} className="mt-1 h-4 w-4 rounded border-gray-300 text-[var(--forest)]" />
        <span className="text-sm text-gray-700">
          <span className="font-medium text-[var(--ink)]">Require immediate re-signature</span>
          <span className="block text-xs text-[var(--sage)]">
            {hasCurrent
              ? "Left unticked, the new text starts on the next January 1 or July 1 and this period's signatures still count."
              : "The first text applies to this period at once."}
          </span>
        </span>
      </label>
      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
      {confirming ? (
        <div role="alertdialog" aria-label="Confirm publishing" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-medium">Publish this text? It can&apos;t be edited afterwards; a change is a new version.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={publish} disabled={pending} className="min-h-[44px] rounded-full bg-[var(--forest-bright)] px-5 text-sm font-medium text-white disabled:opacity-60">{pending ? "Publishing…" : "Yes, publish"}</button>
            <button type="button" onClick={() => setConfirming(false)} disabled={pending} className="min-h-[44px] rounded-full border border-gray-300 bg-white px-5 text-sm font-medium text-gray-700">Cancel</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="min-h-[44px] rounded-full bg-[var(--forest-bright)] px-6 text-sm font-medium text-white hover:bg-[var(--forest-bright-hover)]">Publish</button>
      )}
    </div>
  );
}

/** Settings: the confidentiality agreement interpreters renew every January 1 and July 1, and the form to publish a new text. */
export function ConfidentialityAgreementCard() {
  const [admin, setAdmin] = useState<ConfidentialityAdmin | null>(null);
  const [formKey, setFormKey] = useState(0);
  const load = useCallback(() => getConfidentialityAdmin().then(setAdmin).catch(() => undefined), []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6" data-confidentiality-card="">
      <h2 className="mb-1 text-lg font-semibold text-[var(--ink)]">Confidentiality agreement</h2>
      <p className="mb-5 text-[14px] text-[var(--sage)]">Interpreters on your roster read and sign it in terpDESK every January 1 and July 1. It never blocks offers or bookings.</p>
      {!admin ? (
        <p className="text-sm text-[var(--sage)]">Loading…</p>
      ) : !admin.setUp ? (
        <p className="text-sm text-gray-700">The confidentiality agreement isn&apos;t set up on this database yet.</p>
      ) : (
        <>
          {admin.current ? (
            <p className="mb-2 text-sm text-gray-700">
              In force: <span className="font-medium text-[var(--ink)]">{admin.current.title}</span>, published {formatWhen(admin.current.publishedAt)}
              {admin.current.publishedByName ? ` by ${admin.current.publishedByName}` : ""}, from {admin.current.effectivePeriodLabel}.
            </p>
          ) : (
            <p className="mb-2 text-sm text-gray-700">Nothing published yet. Replace the placeholder with your exact HIPAA and HCA wording, then publish.</p>
          )}
          {admin.upcoming && <p className="mb-2 text-sm text-gray-700">Next: <span className="font-medium">{admin.upcoming.title}</span>, from {admin.upcoming.effectivePeriodLabel}.</p>}
          <div className="mt-4">
            <AgreementPublishForm
              key={formKey}
              initialTitle={admin.current?.title ?? admin.template.title}
              initialBody={admin.current?.body ?? admin.template.body}
              hasCurrent={Boolean(admin.current)}
              onPublished={() => {
                void load().then(() => setFormKey((k) => k + 1));
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}
