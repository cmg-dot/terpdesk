"use client";

import { useEffect, useState } from "react";

/** True from the `md` breakpoint up. False on the server and the first client render, so the server HTML has no parallax in it. */
export function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}
