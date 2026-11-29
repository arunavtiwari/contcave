import type { RefObject } from "react";

import Button from "@/components/ui/Button";
import Spinner from "@/components/ui/Spinner";
import type { InfiniteStatus } from "@/hooks/useInfiniteList";

type Props = {
  sentinelRef: RefObject<HTMLDivElement | null>;
  status: InfiniteStatus;
  onRetry: () => void;
  noun: string;
};

export default function InfiniteListFooter({ sentinelRef, status, onRetry, noun }: Props) {
  return (
    <>
      <div ref={sentinelRef} aria-hidden="true" />
      <p role="status" className="sr-only">{status === "loading" ? `Loading ${noun}` : ""}</p>
      {status === "loading" && (
        <div className="mt-8 flex justify-center">
          <Spinner size="md" />
        </div>
      )}
      {status === "error" && (
        <p className="mt-8 text-center text-sm text-muted-foreground">
          Couldn&apos;t load more {noun}.{" "}
          <Button variant="link" size="sm" className="inline-flex min-h-11 text-base" onClick={onRetry} label="Try again" />
        </p>
      )}
    </>
  );
}
