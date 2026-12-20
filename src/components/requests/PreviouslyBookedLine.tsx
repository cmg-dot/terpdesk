import { previouslyBookedText } from "@/lib/previouslyBooked";
import type { PreviousBooking } from "@/lib/previouslyBooked";

/** Inside the cancelled job's notice (staff only): "Previously booked: William Ross". Nothing when nobody was booked. */
export function PreviouslyBookedLine({ list }: { list: readonly PreviousBooking[] | undefined }) {
  const text = previouslyBookedText(list);
  if (!text) return null;
  return (
    <p data-previously-booked="" className="mt-2 font-semibold">
      {text}
    </p>
  );
}
