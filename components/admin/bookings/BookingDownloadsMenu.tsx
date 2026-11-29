import { FiDownload, FiMoreVertical } from "react-icons/fi";

import Button from "@/components/ui/Button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/DropdownMenu";
import type { BookingDownload } from "@/lib/admin/bookingDownloads";

export default function BookingDownloadsMenu({ bookingRef, downloads }: { bookingRef: string; downloads: BookingDownload[] }) {
  const trigger = (
    <Button
      icon={FiMoreVertical}
      isIconOnly
      outline
      aria-label={`Downloads for ${bookingRef}`}
      disabled={downloads.length === 0}
      tooltip={downloads.length === 0 ? "No documents yet" : undefined}
    />
  );
  if (downloads.length === 0) return trigger;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-56">
        {downloads.map((download) => (
          <DropdownMenuItem key={download.label} size="sm" icon={FiDownload} label={download.label} href={download.href} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
