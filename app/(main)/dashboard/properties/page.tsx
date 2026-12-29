import type { Metadata } from "next";
import { Suspense } from "react";

import PropertiesClient from "@/app/(main)/dashboard/properties/PropertiesClient";
import getCurrentUser from "@/app/actions/getCurrentUser";
import ListingGridSkeleton from "@/components/listing/ListingGridSkeleton";
import ListYourSpaceButton from "@/components/listing/ListYourSpaceButton";
import EmptyState from "@/components/ui/EmptyState";
import Heading from "@/components/ui/Heading";
import { getPropertiesPage } from "@/lib/dashboard/lists";
import { getListingDraftSummary } from "@/lib/listing/drafts";

export const metadata: Metadata = {
  title: "My Properties",
  description: "Manage the listings you host on ContCave, update details, and keep availability in sync.",
};

const PropertiesPage = () => {
  return (
    <div className="space-y-8">
      <Heading title="My properties" subtitle="Manage and update your listings" />
      <Suspense fallback={<ListingGridSkeleton />}>
        <PropertiesContent />
      </Suspense>
    </div>
  );
};

async function PropertiesContent() {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return <EmptyState title="Unauthorized" subtitle="Please login" />;
  }

  const [firstPage, draft] = await Promise.all([getPropertiesPage(currentUser.id), getListingDraftSummary(currentUser.id)]);

  if (firstPage.items.length === 0 && !draft) {
    return (
      <EmptyState
        title="No properties found"
        subtitle="Looks like you don't have any listing"
        action={<ListYourSpaceButton />}
      />
    );
  }

  return <PropertiesClient firstPage={firstPage} draft={draft} currentUser={currentUser} />;
}

export default PropertiesPage;
