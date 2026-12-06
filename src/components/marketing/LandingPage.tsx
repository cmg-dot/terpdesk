import { AudienceSections } from "@/components/marketing/AudienceSections";
import { DemoSection } from "@/components/marketing/DemoSection";
import { Hero } from "@/components/marketing/Hero";
import { MotionRoot } from "@/components/marketing/MotionRoot";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SkipLink } from "@/components/marketing/SkipLink";
import { LEGAL_CONTACT } from "@/lib/legal/contact";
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
        <main id="main" className="outline-none" tabIndex={-1}>
          <Hero demoHref={demo} contactHref={`mailto:${LEGAL_CONTACT.email}`} />
          <AudienceSections />
          <DemoSection demoHref={demo} />
        </main>
        <SiteFooter />
      </div>
    </MotionRoot>
  );
}
