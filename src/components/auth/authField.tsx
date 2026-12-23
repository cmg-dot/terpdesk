import type { LucideIcon } from "lucide-react";

/**
 * The sign-in card's fields, shared by sign-in, reset password and sign-up. `login-field` also paints Chrome's autofill in the field's
 * own colour (globals.css). Put the input in a `group relative` box with a FieldIcon first: the icon turns forest while the field has
 * focus. A field marked aria-invalid gets a red border.
 */
export const FIELD =
  "login-field h-11 w-full rounded-xl border border-[#DCE5DF] bg-[#F7F9F7] pl-10 pr-3.5 text-sm text-[var(--ink)] caret-[#0B3B32] outline-none transition-[border-color,box-shadow] duration-150 hover:border-[#C9D6CE] focus:border-[#0B3B32] focus:ring-2 focus:ring-[#10B981]/25 disabled:opacity-60 aria-[invalid=true]:border-red-400 aria-[invalid=true]:focus:border-red-600 aria-[invalid=true]:focus:ring-red-500/20";
/** A field shown for reference only (the address a sign-up link was sent to): muted, and no hover or focus change. */
export const FIELD_READONLY = "cursor-default text-[var(--sage)] hover:border-[#DCE5DF] focus:border-[#DCE5DF] focus:ring-0";
export const FIELD_LABEL = "block text-xs font-medium text-[var(--ink)] lg:text-sm";
export const FIELD_ICON =
  "pointer-events-none absolute left-3.5 top-1/2 z-10 h-4 w-4 -translate-y-1/2 text-[#7C8C86] transition-colors duration-150 group-focus-within:text-[#0B3B32]";
/** A field's error line: red-600 keeps 4.5:1 on white. */
export const FIELD_ERROR = "text-xs text-red-600";

/** The leading icon inside a field box. Decorative: the label names the field. */
export const FieldIcon = ({ icon: Icon }: { icon: LucideIcon }) => <Icon aria-hidden="true" className={FIELD_ICON} strokeWidth={2} />;
