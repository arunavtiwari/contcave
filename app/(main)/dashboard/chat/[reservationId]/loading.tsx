import Skeleton from "@/components/ui/Skeleton";

const BUBBLES = [
    "w-3/5 self-start",
    "w-2/5 self-start",
    "w-1/2 self-end",
    "w-3/5 self-start",
    "w-2/5 self-end",
];

export default function ChatLoading() {
    return (
        <div data-fill-viewport className="flex min-h-0 flex-1 flex-col gap-6">
            <Skeleton className="h-9 w-72 max-w-full rounded-lg" />
            <div className="flex w-full flex-col gap-4 lg:min-h-0 lg:flex-1 lg:flex-row">
                <div className="flex h-[70dvh] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-background lg:h-auto lg:min-h-112 lg:flex-1">
                    <div className="flex grow flex-col gap-4 overflow-hidden px-4 py-5 sm:px-6">
                        <Skeleton className="h-4 w-28 self-center rounded-md" />
                        {BUBBLES.map((className, index) => (
                            <Skeleton key={index} className={`h-11 rounded-2xl ${className}`} />
                        ))}
                    </div>
                    <div className="flex-none border-t border-border p-3 sm:p-4">
                        <Skeleton className="h-12 w-full rounded-xl" />
                    </div>
                </div>
                <div className="w-full shrink-0 rounded-xl border border-border bg-background p-4 lg:w-85">
                    <Skeleton className="aspect-16/10 w-full rounded-lg" />
                    <Skeleton className="mt-3 h-6 w-3/4 rounded-md" />
                    <div className="mt-3 flex flex-col gap-2">
                        {Array.from({ length: 3 }).map((_, index) => (
                            <div key={index} className="flex justify-between gap-4">
                                <Skeleton className="h-5 w-16 rounded-md" />
                                <Skeleton className="h-5 w-28 rounded-md" />
                            </div>
                        ))}
                    </div>
                    <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
                        <div className="flex justify-between gap-4">
                            <Skeleton className="h-5 w-14 rounded-md" />
                            <Skeleton className="h-5 w-16 rounded-md" />
                        </div>
                        <div className="flex justify-between gap-4">
                            <Skeleton className="h-6 w-14 rounded-md" />
                            <Skeleton className="h-6 w-20 rounded-md" />
                        </div>
                    </div>
                    <Skeleton className="mt-4 h-10 w-full rounded-xl" />
                </div>
            </div>
        </div>
    );
}
