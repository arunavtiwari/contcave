"use client";

import Image, { type ImageProps } from "next/image";
import { useState } from "react";

export default function StoredImage({ src, alt, unoptimized, onError, ...props }: ImageProps) {
    const [failedSrc, setFailedSrc] = useState<ImageProps["src"] | null>(null);
    const showsOriginal = unoptimized || failedSrc === src;

    return (
        <Image
            {...props}
            src={src}
            alt={alt}
            unoptimized={showsOriginal}
            onError={(event) => {
                if (showsOriginal) onError?.(event);
                else setFailedSrc(src);
            }}
        />
    );
}
