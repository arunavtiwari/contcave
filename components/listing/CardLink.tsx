import Link from "next/link";
import type { ReactNode } from "react";

type CardLinkProps = {
    href: string | null;
    target?: "_blank";
    className: string;
    children: ReactNode;
};

export default function CardLink({ href, target, className, children }: CardLinkProps) {
    if (!href) return <div className={className}>{children}</div>;

    return (
        <Link href={href} target={target} rel={target ? "noopener" : undefined} className={className}>
            {children}
        </Link>
    );
}
