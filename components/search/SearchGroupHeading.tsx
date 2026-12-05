/** A group's label in the search palette, passed to cmdk as the group heading. */
export default function SearchGroupHeading({ label }: { label: string }) {
    return <span className="block truncate px-3 pb-1.5 pt-3 text-xs font-medium text-muted-foreground">{label}</span>;
}
