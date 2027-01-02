import type { Metadata } from "next";
import { SEO_LANDING_PAGES } from "@/lib/seo/landing-pages";
import {
  SeoLandingPageView,
  generateLandingMetadata,
} from "@/components/public/seo-landing-page-view";

const def = SEO_LANDING_PAGES["vallabh-vidyanagar"];

export async function generateMetadata(): Promise<Metadata> {
  return generateLandingMetadata(def);
}

export default function VallabhVidyanagarSchoolsPage() {
  return <SeoLandingPageView def={def} />;
}
