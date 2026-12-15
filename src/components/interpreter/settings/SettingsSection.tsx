import type { ReactNode } from "react";

/**
 * One labelled group on /interpreter-settings: on a wide screen the heading and its one-line purpose sit in a left column beside the
 * controls; on a phone the heading sits above them. A hairline above each group separates it from the last.
 */
export function SettingsSection({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-4 border-t border-gray-200 pt-8 md:grid-cols-[220px_minmax(0,1fr)] md:gap-10">
      <div>
        <h2 id={id} className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--ink)]">{title}</h2>
        <p className="mt-1 max-w-[34ch] text-[14px] leading-snug text-[var(--sage)]">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
