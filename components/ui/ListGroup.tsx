import Link from "next/link";
import { Children, type ReactNode } from "react";
import type { IconType } from "react-icons";
import { FiChevronRight } from "react-icons/fi";

import { cn } from "@/lib/utils";

type ListRowProps = {
  label: ReactNode;
  icon?: IconType;
  href?: string;
  onClick?: () => void;
  chevron?: boolean;
  destructive?: boolean;
  className?: string;
};

export function ListRow({ label, icon: Icon, href, onClick, chevron = true, destructive, className }: ListRowProps) {
  const interactive = Boolean(href || onClick);
  const classes = cn(
    "flex min-h-12 w-full items-center gap-4 border border-transparent px-4 text-left text-base text-foreground outline-none",
    interactive && "cursor-pointer transition-colors hover:bg-muted active:bg-muted focus-visible:border-foreground",
    destructive && "text-destructive",
    className
  );
  const content = (
    <>
      {Icon && <Icon size={20} aria-hidden="true" className={destructive ? undefined : "text-muted-foreground"} />}
      <span className="min-w-0 flex-1">{label}</span>
      {chevron && interactive && <FiChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />}
    </>
  );

  if (href) return <Link href={href} onClick={onClick} className={classes}>{content}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={classes}>{content}</button>;
  return <div className={classes}>{content}</div>;
}

type ListGroupProps = {
  title?: string;
  description?: string;
  children: ReactNode;
};

export function ListGroup({ title, description, children }: ListGroupProps) {
  return (
    <section className="flex flex-col gap-2">
      {(title || description) && (
        <div className="flex flex-col gap-0.5">
          {title && <h3 className="text-base font-semibold text-foreground">{title}</h3>}
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      )}
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
        {Children.map(children, (child) => <li>{child}</li>)}
      </ul>
    </section>
  );
}
