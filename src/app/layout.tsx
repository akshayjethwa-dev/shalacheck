import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

import { getSiteUrl } from "@/lib/seo";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const fraunces = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title:
    "ShalaCheck — Schools in Anand & Vallabh Vidyanagar | Fees, Infrastructure & Data",
  description:
    "Compare schools in Anand and Vallabh Vidyanagar by fees, infrastructure, teacher-student ratio, and verified disclosures. Read how we verify.",
  openGraph: {
    type: "website",
    siteName: "ShalaCheck",
    title:
      "ShalaCheck — Schools in Anand & Vallabh Vidyanagar | Fees, Infrastructure & Data",
    description:
      "Compare schools in Anand and Vallabh Vidyanagar by fees, infrastructure, teacher-student ratio, and verified disclosures. Read how we verify.",
  },
  twitter: {
    card: "summary_large_image",
    title:
      "ShalaCheck — Schools in Anand & Vallabh Vidyanagar | Fees, Infrastructure & Data",
    description:
      "Compare schools in Anand and Vallabh Vidyanagar by fees, infrastructure, teacher-student ratio, and verified disclosures. Read how we verify.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${fraunces.variable} ${ibmPlexMono.variable} h-full antialiased scroll-smooth`}
    >
      <body className="min-h-full bg-background text-foreground font-sans">
        {children}
      </body>
    </html>
  );
}
