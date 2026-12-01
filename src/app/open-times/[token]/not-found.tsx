import { OpenTimesFrame } from "@/components/share/OpenTimesView";

/** The one answer for any address that is not a live link, so it never says which kind it is. */
export default function ShareLinkNotFound() {
  return (
    <OpenTimesFrame>
      <h1 className="text-lg font-semibold text-[var(--ink)]">This link is not available.</h1>
      <p className="mt-2 text-[13px] text-[var(--sage)]">Ask the person who sent it for a new one.</p>
    </OpenTimesFrame>
  );
}
