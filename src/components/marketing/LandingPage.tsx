import { MotionRoot } from "@/components/marketing/MotionRoot";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SkipLink } from "@/components/marketing/SkipLink";
import { demoHref } from "@/lib/marketing/entry";

/**
 * The whole landing page: skip link, header, the page's sections, footer. The palette class keeps it forest and cream whatever workspace
 * theme a signed-in visitor has. Sections are drawn in `<main>`; each is added by its own component.
 */
export function LandingPage({ workspaceHref }: { workspaceHref: string | null }) {
  const demo = demoHref(process.env.NEXT_PUBLIC_DEMO_URL);
  return (
    <MotionRoot>
      <div className="terp-landing">
        <SkipLink />
        <SiteHeader workspaceHref={workspaceHref} demoHref={demo} />
        <main id="main" className="outline-none" tabIndex={-1}></main>
        <SiteFooter />
      </div>
    </MotionRoot>
  );
}
