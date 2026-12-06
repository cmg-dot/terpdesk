"use client";

import { useEffect, useState } from "react";

/** True from `minWidth` px up (default the `md` breakpoint). False on the server and the first client render, so the server HTML has no parallax in it. */
export function useWide(minWidth = 768): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(`(min-width: ${minWidth}px)`);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [minWidth]);
  return wide;
}
