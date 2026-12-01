import "server-only";

import prisma from "@/lib/prismadb";

/** Studios over ₹5 crore turnover need an IRN on business invoices, which isn't supported yet. */
export async function studioBlocksBusinessInvoices(ownerId: string) {
  const details = await prisma.paymentDetails.findUnique({
    where: { userId: ownerId },
    select: { turnoverAbove5Cr: true },
  });
  return details?.turnoverAbove5Cr ?? false;
}
