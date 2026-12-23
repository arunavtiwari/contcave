import type { ReactNode } from "react";

type SearchRowProps = { media: ReactNode; title: ReactNode; detail?: ReactNode; trailing?: ReactNode };

/** The content of a search row: picture or icon, title over a detail line, and something small on the right. */
export default function SearchRow({ media, title, detail, trailing }: SearchRowProps) {
    return (
        <>
            {media}
            <span className="min-w-0 flex-1">
                <span className="flex h-5 min-w-0 items-center gap-2 text-[15px] font-medium text-foreground">{title}</span>
                {detail && <span className="block truncate text-[13px] leading-5 text-foreground/70">{detail}</span>}
            </span>
            {trailing}
        </>
    );
}
