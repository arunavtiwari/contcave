import type { Metadata } from "next";
import React from "react";

import AboutContent from "@/components/about/AboutContent";
import AboutHero from "@/components/about/AboutHero";
import Container from "@/components/layout/Container";
import { BRAND_NAME, brandSocialImage, socialMetadata } from "@/lib/seo";

const DESCRIPTION =
  "Learn how ContCave empowers creatives with a curated network of production-ready studios, industry partners, and hands-on support." as const;

export const metadata: Metadata = {
  title: "About Us",
  description: DESCRIPTION,
  keywords: [
    "ContCave about",
    "studio marketplace",
    "creative platform India",
    "Arkanet Ventures",
  ],
  alternates: { canonical: "/about" },
  ...socialMetadata({ title: "About Us", description: DESCRIPTION, path: "/about", image: brandSocialImage(`About ${BRAND_NAME}`) }),
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
    },
  },
};

const About = async () => {
  return (
    <main className="bg-background">
      <AboutHero />
      <Container>
        <AboutContent />
      </Container>
    </main>
  );
};

export default About;
