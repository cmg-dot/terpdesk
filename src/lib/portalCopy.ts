/** The portal button's words and target, shared by the server pages and the pure offer-receipt shell. Pure. */
export const PORTAL_LABEL = "Open terpDESK Portal";

/** The job in the app when it is known, else the interpreter's jobs list. */
export const portalPath = (offerId: string | null): string => (offerId ? `/jobs/${offerId}` : "/jobs");
