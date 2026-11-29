import { FiDownload } from "react-icons/fi";

import RowActions from "@/components/ui/RowActions";
import type { BookingDownload } from "@/lib/admin/bookingDownloads";

export default function BookingDownloadsMenu({ bookingRef, downloads }: { bookingRef: string; downloads: BookingDownload[] }) {
  return (
    <RowActions
      ariaLabel={`Downloads for ${bookingRef}`}
      emptyTooltip="No documents yet"
      actions={downloads.map((download) => ({ label: download.label, href: download.href, icon: FiDownload }))}
    />
  );
}
