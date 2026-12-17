import { z } from "zod";
import type { PositionId } from "@/lib/positions";
import { positionIdSchema } from "@/lib/validation/position";

/** Shared by the Job Details panel and the server action (the real check). */
export const assignInterpreterDirectlySchema = z.object({
  jobId: z.string().uuid(),
  interpreterId: z.string().uuid(),
  // A job has one or more independent positions; the server checks this one really exists on the job.
  positionIndex: positionIdSchema.default(1),
  /** Staff's "Client requested" tick (lib/clientRequested.ts); absent (auto-book) leaves the stored flag as it is. */
  clientRequested: z.boolean().optional(),
  /** Staff's optional answer to "Does the interpreter need travel time?" (lib/acceptAnswers.ts staffTravelColumns checks it on the server). */
  travel: z
    .object({ travel: z.enum(["yes", "no"]).optional(), travelHours: z.string().max(4).optional(), travelMinutes: z.string().max(4).optional() })
    .optional(),
});

export type AssignInterpreterDirectlyInput = z.input<typeof assignInterpreterDirectlySchema>;
export type JobPosition = PositionId;
