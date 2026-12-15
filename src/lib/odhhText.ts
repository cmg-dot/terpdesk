/** Small text helpers shared by the ODHH email parsers (pure). Kept apart so the location parser and the main parser can both use them. */

export const MAX_FIELD_LENGTH = 300;
/**
 * A line that may hold a meeting link (the Virtual Meeting, Address and Location lines): a Microsoft Teams join link with its `context=`
 * part runs to 700 characters and more, and one cut short does not open the meeting (production audit, 2026-12-15). The text left once
 * the link is taken out is capped at MAX_FIELD_LENGTH again (odhhLocationParse.ts splitLink).
 */
export const MAX_LINK_LINE_LENGTH = 2000;

/** A form value that means "nothing": "N/A", "None", "No", "-". */
export const EMPTY_VALUE = /^(?:n\/?a|none|no|not applicable|not provided|-+)$/i;

/** The value with its spacing squashed and its length capped (`max`, by default a short field's); null when nothing is left. */
export function cleanValue(value: string | undefined, max: number = MAX_FIELD_LENGTH): string | null {
  if (!value) return null;
  const cleaned = value.replace(/\s+/g, " ").trim().slice(0, max);
  return cleaned.length > 0 ? cleaned : null;
}
