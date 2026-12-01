import Image from "next/image";

import Container from "@/components/layout/Container";
import { BRANDS_SHOT, type ShotBrand } from "@/constants/brandsShot";
import { cn } from "@/lib/utils";

function BrandMark({ brand }: { brand: ShotBrand }) {
    return brand.logo ? (
        <Image
            src={brand.logo}
            alt={brand.name}
            width={120}
            height={32}
            className="h-7 w-auto opacity-60 grayscale transition hover:opacity-100"
        />
    ) : (
        <span className="whitespace-nowrap text-lg font-semibold tracking-tight text-foreground/45 transition hover:text-foreground md:text-xl">
            {brand.name}
        </span>
    );
}

/** Items in one pass of the strip. */
function StripItems({ hidden }: { hidden?: boolean }) {
    return (
        <ul aria-hidden={hidden || undefined} className="flex shrink-0 items-center gap-12 pr-12 motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-y-4 motion-reduce:px-6 md:gap-16 md:pr-16">
            {BRANDS_SHOT.map((brand) => (
                <li key={brand.name}>
                    <BrandMark brand={brand} />
                </li>
            ))}
        </ul>
    );
}

type Props = {
    title?: string;
    className?: string;
};

/** A slow, endless row of brands whose content was shot at ContCave spaces. Pauses on hover. */
export default function BrandStrip({ title = "Brand content shot at ContCave spaces", className }: Props) {
    return (
        <section aria-label={title} className={cn("border-y border-border py-8 md:py-10", className)}>
            <Container>
                <p className="mb-6 text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground">{title}</p>
            </Container>
            <div className="group relative overflow-hidden mask-[linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
                <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:w-full motion-reduce:animate-none motion-reduce:justify-center">
                    <StripItems />
                    {/* Second copy completes the loop; hidden from screen readers and when motion is reduced. */}
                    <div className="contents motion-reduce:hidden">
                        <StripItems hidden />
                    </div>
                </div>
            </div>
        </section>
    );
}
