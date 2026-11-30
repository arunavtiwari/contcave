"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import type { WholeStudioSuggestion } from "@/lib/pricing";
import { pluralize } from "@/lib/strings";
import { formatINR } from "@/lib/utils";
import type { Package } from "@/types/package";

type Props = {
  suggestion: WholeStudioSuggestion;
  onUsePackage: (pkg: Package) => void;
  onBrowsePackages: () => void;
};

export default function PackageSuggestion({ suggestion, onUsePackage, onBrowsePackages }: Props) {
  return (
    <Alert variant="info" role="note" data-testid="whole-studio-suggestion">
      <AlertTitle>Booking the whole studio?</AlertTitle>
      <AlertDescription>
        <p>
          {suggestion.kind === "package"
            ? `${suggestion.package.title} covers every set for the same ${pluralize(Number(suggestion.package.durationHours), "hour")} at ${formatINR(suggestion.price)}. You save ${formatINR(suggestion.savings)}.`
            : "Our packages cover every set."}
        </p>
        <div className="mt-2">
          {suggestion.kind === "package" ? (
            <Button label="Use this package" onClick={() => onUsePackage(suggestion.package)} size="sm" rounded fit />
          ) : (
            <Button label="See packages" onClick={onBrowsePackages} variant="outline" size="sm" rounded fit />
          )}
        </div>
      </AlertDescription>
    </Alert>
  );
}
