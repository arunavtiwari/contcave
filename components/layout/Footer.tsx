import Image from "next/image";

import Container from "@/components/layout/Container";
import CookieSettingsLink from "@/components/layout/CookieSettingsLink";
import ExploreStudios from "@/components/layout/ExploreStudios";
import FooterLinkGroup from "@/components/layout/FooterLinkGroup";
import Logo from "@/components/navbar/Logo";
import EmailShield from "@/components/ui/EmailShield";
import TextLink, { textLinkVariants } from "@/components/ui/TextLink";
import { STUDIO_OWNER_GUIDE_URL } from "@/lib/studioOwnerGuide";

function Footer() {
  return (
    <footer className="bg-muted/30 text-foreground border-t border-border">
      <ExploreStudios />
      <Container>
        <div className="grid grid-cols-1 gap-10 py-12 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
          <div className="flex flex-col items-start gap-6">
            <div className="flex flex-col items-start w-full gap-2 max-w-sm">
              <Logo />
              <p className="text-base text-muted-foreground md:text-sm">
                ContCave helps creators discover, compare, and book verified studios and production-ready spaces across India.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-start gap-4">
              <p className="whitespace-nowrap text-base font-semibold">Follow us</p>
              <div className="flex gap-4 items-center">
                <a href="https://www.linkedin.com/company/contcave/" target="_blank" rel="noopener noreferrer">
                  <Image src="/images/icons/linkedin.png" width={32} height={32} alt="linkedin" className="object-cover hover:scale-105 transition-all contrast-180" />
                </a>
                <a href="https://x.com/contcave/" target="_blank" rel="noopener noreferrer">
                  <Image src="/images/icons/twitter.png" width={32} height={32} alt="twitter" className="object-cover hover:scale-105 transition-all contrast-180" />
                </a>
                <a href="https://www.instagram.com/contcave/" target="_blank" rel="noopener noreferrer">
                  <Image src="/images/icons/instagram.png" width={32} height={32} alt="instagram" className="object-cover hover:scale-105 transition-all contrast-180" />
                </a>
                <a href="https://www.producthunt.com/posts/contcave?embed=true&utm_source=badge-featured&utm_medium=badge&utm_souce=badge-contcave" target="_blank" rel="noopener noreferrer">
                  <Image src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=480635&theme=dark&t=1738752353649" alt="ContCave - We Help creators and brands Shoot Better Content | Product Hunt" width={150} height={32} className="rounded-xl" />
                </a>
              </div>
            </div>

            <div className="flex flex-col space-x-4 justify-center text-left">
              <p className="text-base text-muted-foreground">
                Have a question? Feel free to reach out to us at{" "}
                <EmailShield email="info@contcave.com" className="text-foreground font-semibold underline" />
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 text-sm font-medium text-left max-md:border-t max-md:border-border md:grid-cols-3 md:gap-x-6 md:gap-y-10">
            <FooterLinkGroup title="Company">
              <TextLink variant="muted" href="/about">About</TextLink>
              <TextLink variant="muted" href="/privacy-policy">Privacy policy</TextLink>
              <TextLink variant="muted" href="/terms-and-conditions">Terms & conditions</TextLink>
              <CookieSettingsLink />
              <TextLink variant="muted" href="/blog">Blogs</TextLink>
            </FooterLinkGroup>

            <FooterLinkGroup title="Support">
              <TextLink variant="muted" href="/list-your-space">List your space</TextLink>
              <TextLink variant="muted" rel="noopener noreferrer" target="_blank" href={STUDIO_OWNER_GUIDE_URL}>For studio owners</TextLink>
              <TextLink variant="muted" href="/cancellation">Cancellation policy</TextLink>
              <TextLink variant="muted" href="/verified-vs-curated">Verified vs Curated</TextLink>
              <EmailShield email="info@contcave.com" className={textLinkVariants({ variant: "muted" })}>Contact us</EmailShield>
            </FooterLinkGroup>

            <FooterLinkGroup title="Activities">
              <TextLink variant="muted" href="/studios?type=Fashion+%26+Lifestyle">Fashion shoot</TextLink>
              <TextLink variant="muted" href="/studios?type=Video+%26+Film">Video & film</TextLink>
              <TextLink variant="muted" href="/studios?type=Pre-Wedding">Pre-Wedding Shoot</TextLink>
              <TextLink variant="muted" href="/studios?purpose=backdrop">Backdrop shoots</TextLink>
              <TextLink variant="muted" href="/studios?purpose=podcast">Podcasts</TextLink>
              <TextLink variant="muted" href="/studios?purpose=event">Events & workshops</TextLink>
              <TextLink variant="muted" href="/studios?type=Product+%26+E-commerce">Product shoots</TextLink>
            </FooterLinkGroup>
          </div>
        </div>
      </Container>
      <div className="bg-foreground text-background py-3 px-6 text-xs text-center text-balance">
        © {new Date().getFullYear()} ContCave by Arkanet Ventures LLP. All rights reserved.
      </div>
    </footer>
  );
}

export default Footer;
