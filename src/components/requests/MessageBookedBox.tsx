"use client";

import { useState } from "react";
import { messageBookedInterpreters } from "@/app/actions/messageBooked";
import { Composer } from "@/components/questions/Composer";
import { BOOKED_MESSAGE_MAX } from "@/lib/bookedMessage";

/**
 * "Message everyone booked" on the request page: one note to every interpreter booked on the job, shown in their Questions and messages.
 * Nothing when nobody is booked.
 */
export function MessageBookedBox({ requestId, bookedCount }: { requestId: string; bookedCount: number }) {
  const [sent, setSent] = useState<string | null>(null);
  if (bookedCount < 1) return null;
  const who = bookedCount === 1 ? "the booked interpreter" : `all ${bookedCount} booked interpreters`;

  const send = async (text: string): Promise<string | null> => {
    setSent(null);
    const result = await messageBookedInterpreters({ requestId, message: text });
    if (!result.success) return result.error;
    setSent(`Sent to ${result.sent === 1 ? "1 interpreter" : `${result.sent} interpreters`}.`);
    return null;
  };

  return (
    <section data-message-booked="" aria-labelledby={`message-booked-${requestId}`} className="mb-6 rounded-2xl border border-gray-200 bg-white p-5">
      <h3 id={`message-booked-${requestId}`} className="text-[15px] font-semibold text-[var(--ink)]">Message everyone booked</h3>
      <p className="mb-3 text-xs text-[var(--sage)]">Goes to {bookedCount === 1 ? "1 booked interpreter" : `${bookedCount} booked interpreters`}, in their Questions and messages on this job.</p>
      <Composer
        id={`message-booked-box-${requestId}`}
        label={`Message to ${who}`}
        placeholder="e.g. Parking has moved to lot C. Please check in at the main desk."
        max={BOOKED_MESSAGE_MAX}
        hint="They're told in terpDESK and by email. The email never includes the message."
        sendLabel="Send to all"
        onSend={send}
        emptyError="Write a message first."
      />
      {sent && <p role="status" className="mt-2 text-xs text-[var(--sage)]">{sent}</p>}
    </section>
  );
}
