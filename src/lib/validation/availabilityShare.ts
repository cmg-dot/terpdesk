import { z } from "zod";

/** What a share link may be, and what the browser may send about one. Pure: the card uses the same limits. */

export const MAX_ACTIVE_LINKS = 5;
export const SHARE_DAYS_OPTIONS = [7, 30, 90] as const;
export type ShareDays = (typeof SHARE_DAYS_OPTIONS)[number];
export const DEFAULT_SHARE_DAYS: ShareDays = 30;
export const LABEL_MAX = 60;

const NEEDS_LABEL = "Give the link a label.";
const BAD_DAYS = "Choose 7, 30 or 90 days.";

export const createShareLinkSchema = z.object({
  label: z
    .string({ required_error: NEEDS_LABEL, invalid_type_error: NEEDS_LABEL })
    .trim()
    .min(1, NEEDS_LABEL)
    .max(LABEL_MAX, "Keep the label to 60 characters."),
  days: z.custom<ShareDays>((value) => (SHARE_DAYS_OPTIONS as readonly unknown[]).includes(value), { message: BAD_DAYS }),
});

export const revokeShareLinkSchema = z.object({ linkId: z.string().uuid() });
