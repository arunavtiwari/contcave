import "server-only";

import prisma from "@/lib/prismadb";

export async function loadAmenityNames(): Promise<(ids: string[]) => string[]> {
    const amenities = await prisma.amenities.findMany({ select: { id: true, name: true } });
    const names = new Map(amenities.map((amenity) => [amenity.id, amenity.name]));
    return (amenityIds) => amenityIds.map((id) => names.get(id)).filter((name): name is string => Boolean(name));
}
