"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/ui/Sheet";

/**
 * The account detail drawer: the shared Sheet (Escape, a click on the backdrop and Close all close it; focus stays inside and goes
 * back on close). It is open whenever the address names an account; closing goes to the same view without it.
 */
export function AccountDrawer({ title, description, closeHref, children }: { title: string; description: string; closeHref: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <Sheet open title={title} description={description} onClose={() => router.push(closeHref, { scroll: false })}>
      {children}
    </Sheet>
  );
}
