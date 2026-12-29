import Image from "next/image";
import { FiRotateCw } from "react-icons/fi";
import { IoMdClose } from "react-icons/io";

import Button from "@/components/ui/Button";
import MediaButton from "@/components/ui/MediaButton";
import type { PendingUpload } from "@/lib/listing/mediaUpload";

import StepError from "./StepError";

interface FailedUploadsProps {
  items: PendingUpload[];
  retrying: string[];
  onRetry: (item: PendingUpload) => void;
  onRemove: (item: PendingUpload) => void;
}

const FailedUploads = ({ items, retrying, onRetry, onRemove }: FailedUploadsProps) => {
  if (items.length === 0) return null;

  return (
    <section className="mb-6 flex flex-col gap-3 rounded-xl border border-border p-4" data-testid="failed-uploads">
      <StepError message={items.length === 1 ? "1 file didn't upload" : `${items.length} files didn't upload`} />
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {items.map((item) => {
          const isRetrying = retrying.includes(item.source);
          return (
            <li key={item.source} className="flex flex-col gap-2">
              <div className="relative aspect-square overflow-hidden rounded-xl border border-border bg-muted">
                {item.label === "Video tour" ? (
                  <video src={item.source} muted playsInline preload="metadata" className="size-full object-cover" />
                ) : (
                  <Image fill unoptimized src={item.source} alt={item.label} className="object-cover" />
                )}
                <MediaButton
                  icon={IoMdClose}
                  size="xs"
                  aria-label={`Remove ${item.label.toLowerCase()}`}
                  disabled={isRetrying}
                  onClick={() => onRemove(item)}
                  className="absolute right-2 top-2"
                />
              </div>
              <Button outline icon={FiRotateCw} label="Retry" loading={isRetrying} disabled={isRetrying} onClick={() => onRetry(item)} />
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default FailedUploads;
