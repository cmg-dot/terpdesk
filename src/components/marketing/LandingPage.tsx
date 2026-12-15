import { AudienceSections } from "@/components/marketing/AudienceSections";
import { ClosingCta } from "@/components/marketing/ClosingCta";
import { DemoSection } from "@/components/marketing/DemoSection";
import { FaqSection } from "@/components/marketing/FaqSection";
import { GalleryBand } from "@/components/marketing/GalleryBand";
import { Hero } from "@/components/marketing/Hero";
import { MotionRoot } from "@/components/marketing/MotionRoot";
import { ProductTour } from "@/components/marketing/ProductTour";
import { SecuritySection } from "@/components/marketing/SecuritySection";
import { SiteFooter } from "@/components/marketing/SiteFooter";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { SkipLink } from "@/components/marketing/SkipLink";
import { SmoothScroll } from "@/components/marketing/SmoothScroll";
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
      <div className="terp-landing keep-light">
        <SmoothScroll />
        <SkipLink />
        <SiteHeader workspaceHref={workspaceHref} demoHref={demo} />
        <main id="main" className="outline-none" tabIndex={-1}>
          <Hero demoHref={demo} contactHref={`mailto:${LEGAL_CONTACT.email}`} />
          <GalleryBand />
          <ProductTour />
          <AudienceSections />
          <DemoSection demoHref={demo} />
          <SecuritySection />
          <FaqSection />
          <ClosingCta demoHref={demo} />
        </main>
        <SiteFooter />
      </div>
    </MotionRoot>
  );
}
