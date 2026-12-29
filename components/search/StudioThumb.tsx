import type { IconType } from "react-icons";
import { IoCameraOutline } from "react-icons/io5";

import StoredImage from "@/components/ui/StoredImage";
import { cn } from "@/lib/utils";

type StudioThumbProps = { image?: string | null; icon?: IconType; className?: string };

export default function StudioThumb({ image, icon: Icon = IoCameraOutline, className }: StudioThumbProps) {
    return (
        <span className={cn("relative flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg text-foreground", image ? "bg-neutral-200" : "bg-background", className)}>
            {image ? <StoredImage src={image} alt="" fill sizes="56px" className="object-cover" /> : <Icon size={18} aria-hidden />}
        </span>
    );
}
