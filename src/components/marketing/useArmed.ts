"use client";

import { useEffect, useState } from "react";

/** False on the server and in the first client render; true once the page has hydrated. Hidden-until-seen styles wait for it. */
export function useArmed(): boolean {
  const [armed, setArmed] = useState(false);
  useEffect(() => setArmed(true), []);
  return armed;
}
