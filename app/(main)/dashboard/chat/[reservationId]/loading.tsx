import Skeleton from "@/components/ui/Skeleton";

export default function ChatLoading() {
    return (
        <div data-fill-viewport className="flex min-h-0 flex-1 flex-col gap-8">
            <Skeleton className="h-9 w-72 rounded-lg" />
            <div className="flex w-full flex-col gap-5 lg:min-h-0 lg:flex-1 lg:flex-row">
                <div className="flex h-[70dvh] min-w-0 flex-col gap-3 rounded-xl border border-border bg-muted p-4 lg:h-auto lg:min-h-112 lg:flex-1">
                    {Array.from({ length: 6 }).map((_, index) => (
                        <Skeleton key={index} className={`h-12 rounded-xl ${index % 2 === 0 ? "w-2/3 self-start" : "w-1/2 self-end"}`} />
                    ))}
                </div>
                <Skeleton className="h-96 w-full shrink-0 rounded-xl lg:h-auto lg:w-85" />
            </div>
        </div>
    );
}
