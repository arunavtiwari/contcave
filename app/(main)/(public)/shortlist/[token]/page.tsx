import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LuCalendarDays } from "react-icons/lu";

import getCurrentUser from "@/app/actions/getCurrentUser";
import Container from "@/components/layout/Container";
import PublicPageShell from "@/components/layout/PublicPageShell";
import ListingCard from "@/components/listing/ListingCard";
import { FEED_PRIORITY_CARDS } from "@/lib/listing/feedPages";
import { ListingService } from "@/lib/listing/service";
import { loadStudioCards } from "@/lib/listing/studioCards";
import prisma from "@/lib/prismadb";
import { pluralize } from "@/lib/strings";

export const metadata: Metadata = {
    title: "Your studio shortlist",
    description: "Studios picked for your shoot by ContCave.",
    robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const TOKEN = /^[A-Za-z0-9_-]{8,32}$/;

const prettyDate = (dateKey: string) =>
    new Date(`${dateKey}T00:00:00.000Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

async function loadShortlist(token: string) {
    if (!TOKEN.test(token)) return null;
    const shortlist = await prisma.spotShortlist.findUnique({ where: { token } });
    if (!shortlist || shortlist.expiresAt < new Date()) return null;

    const publicIds = new Set(await ListingService.getPublicListingIds(shortlist.listingIds));
    const studios = await loadStudioCards(shortlist.listingIds.filter((id) => publicIds.has(id)));
    return { shortlist, studios };
}

export default async function ShortlistPage({ params }: { params: Promise<{ token: string }> }) {
    const { token } = await params;
    const [data, currentUser] = await Promise.all([loadShortlist(token), getCurrentUser()]);
    if (!data) notFound();
    const { shortlist, studios } = data;

    return (
        <PublicPageShell>
            <Container>
                <header className="max-w-2xl py-10 md:py-14">
                    <p className="text-sm font-medium text-muted-foreground">Shortlist</p>
                    <h1 className="mt-3 text-3xl font-semibold tracking-tight text-foreground md:text-4xl">
                        {pluralize(studios.length, "studio")} picked for your shoot
                    </h1>
                    {shortlist.note && <p className="mt-3 text-base leading-7 text-muted-foreground">{shortlist.note}</p>}
                    {shortlist.date && (
                        <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm text-foreground">
                            <LuCalendarDays size={15} className="text-muted-foreground" aria-hidden />
                            {prettyDate(shortlist.date)}
                        </p>
                    )}
                </header>

                {studios.length === 0 ? (
                    <p className="pb-20 text-muted-foreground">These studios are no longer listed. Start a new search to see what&apos;s available now.</p>
                ) : (
                    <ol className="grid grid-cols-1 gap-8 pb-20 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {studios.map((studio, index) => (
                            <li key={studio.id}>
                                <ListingCard
                                    data={studio}
                                    currentUser={currentUser}
                                    priority={index < FEED_PRIORITY_CARDS}
                                    showListingBadge
                                />
                            </li>
                        ))}
                    </ol>
                )}
            </Container>
        </PublicPageShell>
    );
}
