import type { Audience } from "@/components/marketing/content";

const ORDER: readonly Audience[] = ["agencies", "interpreters"];

/** The tab a key moves to (the tablist keyboard model): arrows cycle, Home and End jump, anything else stays. Pure. */
export function nextTab(current: Audience, key: string): Audience {
  const at = ORDER.indexOf(current);
  if (key === "ArrowRight") return ORDER[(at + 1) % ORDER.length];
  if (key === "ArrowLeft") return ORDER[(at + ORDER.length - 1) % ORDER.length];
  if (key === "Home") return ORDER[0];
  if (key === "End") return ORDER[ORDER.length - 1];
  return current;
}

/** The audience a link like `#interpreters` asks for, or null. */
export function audienceFromHash(hash: string): Audience | null {
  const name = hash.replace(/^#/, "");
  return (ORDER as readonly string[]).includes(name) && hash.startsWith("#") ? (name as Audience) : null;
}
