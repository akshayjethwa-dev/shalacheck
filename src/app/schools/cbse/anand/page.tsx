import type { Metadata } from "next";
import { SEO_LANDING_PAGES } from "@/lib/seo/landing-pages";
import {
  SeoLandingPageView,
  generateLandingMetadata,
} from "@/components/public/seo-landing-page-view";

const def = SEO_LANDING_PAGES["cbse-anand"];

export async function generateMetadata(): Promise<Metadata> {
  return generateLandingMetadata(def);
}

export default function CbseAnandSchoolsPage() {
  return <SeoLandingPageView def={def} />;
}
