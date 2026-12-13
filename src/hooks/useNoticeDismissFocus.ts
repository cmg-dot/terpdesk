"use client";

import { useCallback, useEffect, useRef } from "react";
import { focusDismissTarget } from "@/lib/focusTrap";
import { focusTargetAfterDismiss } from "@/lib/noticeSync";

/**
 * Focus after a banner is dismissed with its × (the owner's accessibility ask): the next banner's ×, else the one before, else the
 * page heading. Call `aim(ids, removedId)` before removing the banner; the focus moves once the list has re-rendered.
 */
export function useNoticeDismissFocus(renderKey: unknown): (ids: readonly string[], removedId: string) => void {
  // undefined = nothing to do; null = the page heading.
  const pending = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (pending.current === undefined) return;
    const target = pending.current;
    pending.current = undefined;
    focusDismissTarget(target);
  }, [renderKey]);
  return useCallback((ids: readonly string[], removedId: string) => {
    pending.current = focusTargetAfterDismiss(ids, removedId);
  }, []);
}
