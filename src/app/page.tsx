import type { Metadata } from "next";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { LandingPage } from "@/components/marketing/LandingPage";
import { seoFor } from "@/components/marketing/seo";
import { authOptions } from "@/lib/auth/options";
import { IS_DEMO_MODE } from "@/lib/demoMode";
import { landingDecision, previewRequested } from "@/lib/marketing/entry";
import "./landing.css";

type SearchParams = Record<string, string | string[] | undefined>;

export function generateMetadata({ searchParams }: { searchParams: SearchParams }): Metadata {
  return seoFor(previewRequested(searchParams));
}

/**
 * The front page. A signed-out visitor reads the landing page; a signed-in one goes to their workspace (the middleware does this first;
 * this is the same rule again); `/?preview=1` lets a signed-in reviewer read the page. The demo deployment keeps its sign-in front door.
 */
export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const session = await getServerSession(authOptions);
  const decision = landingDecision({
    demoMode: IS_DEMO_MODE,
    session: session?.user ? { role: session.user.role, idleExpired: session.user.idleExpired } : null,
    preview: previewRequested(searchParams),
  });
  if (decision.kind === "redirect") redirect(decision.to);
  return <LandingPage workspaceHref={decision.workspaceHref} />;
}
