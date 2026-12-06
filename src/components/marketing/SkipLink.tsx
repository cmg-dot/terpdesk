/** The first thing a keyboard visitor reaches: a way past the header to the page itself. */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-[var(--forest)] focus:px-5 focus:py-3 focus:text-sm focus:font-medium focus:text-white focus:outline-none focus:ring-2 focus:ring-[var(--forest)] focus:ring-offset-2"
    >
      Skip to content
    </a>
  );
}
