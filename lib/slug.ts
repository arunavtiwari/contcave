import prisma from "@/lib/prismadb";
import { slugify } from "@/lib/strings";

export async function isSlugTaken(slug: string, exceptListingId?: string): Promise<boolean> {
    const holder = await prisma.listing.findFirst({
        where: {
            OR: [{ slug }, { previousSlugs: { has: slug } }],
            ...(exceptListingId ? { id: { not: exceptListingId } } : {}),
        },
        select: { id: true },
    });
    return holder !== null;
}

export async function generateUniqueSlug(title: string): Promise<string> {
    const baseSlug = slugify(title) || "listing";
    for (let counter = 0; ; counter++) {
        const slug = counter ? `${baseSlug}-${counter}` : baseSlug;
        if (!(await isSlugTaken(slug))) return slug;
    }
}
