"use client";

import { useReducer } from "react";
import { previewAgencyConnection } from "@/app/actions/agencyPreview";
import type { PreviewStatus } from "@/app/actions/agencyPreview";

export interface JoinCodeState {
  code: string;
  checking: boolean;
  /** Set only by a successful check of exactly the code now typed: typing anything clears it. */
  preview: { agencyName: string; status: PreviewStatus } | null;
  error: string;
  sent: boolean;
}

export type JoinCodeAction =
  | { type: "typed"; code: string }
  | { type: "checking" }
  | { type: "checked"; preview: NonNullable<JoinCodeState["preview"]> }
  | { type: "failed"; error: string }
  | { type: "sent" };

export const INITIAL_JOIN_CODE: JoinCodeState = { code: "", checking: false, preview: null, error: "", sent: false };
const GENERIC = "Something went wrong. Please try again.";

export function joinCodeReducer(state: JoinCodeState, action: JoinCodeAction): JoinCodeState {
  switch (action.type) {
    case "typed": return { ...INITIAL_JOIN_CODE, code: action.code };
    case "checking": return { ...state, checking: true, error: "", sent: false };
    case "checked": return { ...state, checking: false, preview: action.preview };
    case "failed": return { ...state, checking: false, error: action.error };
    case "sent": return { ...INITIAL_JOIN_CODE, sent: true };
  }
}

/** Check a join code, then send the request. `send` is the existing send action; `onSent` reloads the interpreter's requests. */
export function useJoinCodePreview({ send, onSent }: { send: (code: string) => Promise<{ error?: string; success?: boolean }>; onSent: () => void }) {
  const [state, dispatch] = useReducer(joinCodeReducer, INITIAL_JOIN_CODE);
  const setCode = (code: string): void => dispatch({ type: "typed", code });

  const check = async (): Promise<void> => {
    if (!state.code.trim() || state.checking) return;
    dispatch({ type: "checking" });
    try {
      const result = await previewAgencyConnection(state.code);
      dispatch(result.success ? { type: "checked", preview: { agencyName: result.agencyName, status: result.status } } : { type: "failed", error: result.error });
    } catch {
      dispatch({ type: "failed", error: GENERIC });
    }
  };

  const sendRequest = async (): Promise<void> => {
    if (!state.code.trim() || state.checking) return;
    dispatch({ type: "checking" });
    try {
      const result = await send(state.code);
      if (result.error) {
        dispatch({ type: "failed", error: result.error });
        return;
      }
      dispatch({ type: "sent" });
      onSent();
    } catch {
      dispatch({ type: "failed", error: GENERIC });
    }
  };

  return { state, setCode, check, sendRequest };
}
