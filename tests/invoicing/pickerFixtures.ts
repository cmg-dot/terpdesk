import { toPersonalJobView } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";

/** 45 invoiceable jobs for the New invoice picker, newest first: 15 in each of Nov, Oct and Sep 2026, two labelled "Dr. Lee follow-up", three signed off. */

export const PICKER_ZONE = "America/Los_Angeles";

export const pickerJob = (startMs: number, n: number, label: string): PersonalJobView =>
  toPersonalJobView({
    id: `job-${n}`, label, setting: "Medical", startsAt: new Date(startMs), endsAt: new Date(startMs + 60 * 60_000), timeZone: PICKER_ZONE,
    breakMinutes: 0, miles: null, roundTrip: false, countedMiles: null,
  } as never);

// Noon Pacific, days 28 down to 14 of each month.
export const PICKER_JOBS: PersonalJobView[] = [10, 9, 8].flatMap((month, m) =>
  Array.from({ length: 15 }, (_, i) => {
    const n = m * 15 + i;
    return pickerJob(Date.UTC(2026, month, 28 - i, 19, 0), n, n === 0 || n === 7 ? "Dr. Lee follow-up" : "Clinic visit");
  }),
);

const sig = (jobId: string): SignoffMeta => ({
  id: `s-${jobId}`, jobId, signerName: "Pat Lee", interpreterName: "", signedAt: "2026-11-01T19:35:00.000Z",
  hours: { startsAt: "", endsAt: "", breakMinutes: 0, timeZone: PICKER_ZONE, setting: "Medical" },
});
export const PICKER_SIGNOFFS: Record<string, SignoffMeta> = Object.fromEntries([0, 1, 2].map((n) => [`job-${n}`, sig(`job-${n}`)]));
