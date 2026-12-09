/** What a sign-off still needs before Save, in the order the sheet asks for it. Pure. */

export interface SignoffInputs {
  signerName: string;
  staffConfirmed: boolean;
  signerSignature: string | null;
  interpreterSignature: string | null;
}

/** The missing parts, in order; empty when the sign-off can be saved (the same rule as readyToSave: a printed name of 2 or more letters). */
export function missingForSignoff(i: SignoffInputs): string[] {
  return [
    i.signerName.trim().length < 2 ? "printed name" : "",
    i.staffConfirmed ? "" : "staff confirmation",
    i.signerSignature ? "" : "signer's signature",
    i.interpreterSignature ? "" : "interpreter's signature",
  ].filter(Boolean);
}

/** "Still needed: printed name, staff confirmation and signer's signature." or "" when nothing is. */
export function stillNeededText(items: readonly string[]): string {
  if (items.length === 0) return "";
  const list = items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
  return `Still needed: ${list}.`;
}
