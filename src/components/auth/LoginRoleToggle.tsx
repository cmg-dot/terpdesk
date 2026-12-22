"use client";

import { useState } from "react";
import type { MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { Building2, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { AppRole } from "@/lib/auth/routes";

const OPTIONS: readonly { portal: AppRole; label: string; href: string; Icon: LucideIcon }[] = [
  { portal: "interpreter", label: "Interpreter", href: "/login/interpreter", Icon: UserRound },
  { portal: "agency", label: "Agency", href: "/login/agency", Icon: Building2 },
];
const SPRING = { type: "spring", stiffness: 520, damping: 40, mass: 0.8 } as const;
// The pill's glide before the other portal's page takes over (each portal is its own page, so the switch remounts with it).
const GLIDE_MS = 190;

/**
 * Interpreter | Agency at the top of a portal's sign-in card. Two links (middle-click and "open in new tab" still work); a plain click
 * slides the white pill across first, then opens the other portal. With reduced motion it opens straight away.
 */
export function LoginRoleToggle({ current }: { current: AppRole }) {
  const [active, setActive] = useState<AppRole>(current);
  const router = useRouter();
  const reduce = useReducedMotion();

  const choose = (event: MouseEvent<HTMLAnchorElement>, portal: AppRole, href: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (portal === active) return;
    setActive(portal);
    if (reduce) router.push(href);
    else window.setTimeout(() => router.push(href), GLIDE_MS);
  };

  return (
    <nav aria-label="Sign-in portal" className="mb-6 grid grid-cols-2 rounded-full bg-[#F1F5F2] p-1">
      {OPTIONS.map(({ portal, label, href, Icon }) => {
        const on = portal === active;
        return (
          <Link
            key={portal}
            href={href}
            aria-current={portal === current ? "page" : undefined}
            onClick={(event) => choose(event, portal, href)}
            className={`relative flex h-9 items-center justify-center gap-1.5 rounded-full text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#10B981]/40 ${on ? "text-[#0B3B32]" : "text-[var(--sage)] hover:text-[#0B3B32]"}`}
          >
            {on && (
              <motion.span
                layoutId="login-role-pill"
                transition={reduce ? { duration: 0 } : SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-white shadow-[0_1px_2px_rgba(11,59,50,0.08),0_4px_10px_-4px_rgba(11,59,50,0.16)]"
              />
            )}
            <Icon aria-hidden="true" className="relative h-4 w-4" strokeWidth={2} />
            <span className="relative">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
