import {
  CtaSection,
  FaqSection,
  FeaturesSection,
  HeroSection,
  HowItWorksSection,
  ProblemSection,
  ScreenshotsSection,
  SolutionSection,
  TestimonialsSection,
  UseCasesSection,
  WaitlistSection,
} from '@/components/marketing/sections';
import { createMetadata, faqJsonLd } from '@/lib/seo';
import { homepageFaq } from '@/content/faq';

export const metadata = createMetadata();

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd([...homepageFaq])) }}
      />
      <HeroSection />
      <ProblemSection />
      <SolutionSection />
      <FeaturesSection />
      <HowItWorksSection />
      <UseCasesSection />
      <ScreenshotsSection />
      <TestimonialsSection />
      <FaqSection />
      <CtaSection />
      <WaitlistSection />
    </>
  );
}
