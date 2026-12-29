"use client";

import {
    closestCenter,
    DndContext,
    DragEndEvent,
    DragOverlay,
    DragStartEvent,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import {
    arrayMove,
    rectSortingStrategy,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import React, { useId, useState } from "react";
import { IoMdClose } from "react-icons/io";

import MediaButton from "@/components/ui/MediaButton";
import StoredImage from "@/components/ui/StoredImage";
import { isVideoUrl } from "@/lib/utils";

function MediaPreview({ url, alt }: { url: string; alt: string }) {
    return isVideoUrl(url) ? (
        <video src={url} className="h-full w-full object-cover pointer-events-none" muted playsInline aria-label={alt} />
    ) : (
        <StoredImage src={url} alt={alt} fill sizes="128px" className="object-cover pointer-events-none" unoptimized={url.startsWith("blob:")} />
    );
}

interface SortablePhotoItemProps {
    id: string;
    url: string;
    index: number;
    onRemove?: (index: number) => void;
}

function SortablePhotoItem({ id, url, index, onRemove }: SortablePhotoItemProps) {
    const {
        attributes,
        listeners,
        setNodeRef,
        setActivatorNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
        zIndex: isDragging ? 10 : 1,
    };

    return (
        <div ref={setNodeRef} style={style} className="relative h-32 w-32 group">
            <div
                ref={setActivatorNodeRef}
                {...attributes}
                {...listeners}
                aria-label={`Media ${index + 1}, drag or use the keyboard to reorder`}
                className="relative size-full overflow-hidden rounded-xl border cursor-grab touch-none outline-none focus-visible:border-foreground active:cursor-grabbing"
            >
                <MediaPreview url={url} alt={`Media ${index + 1}`} />
            </div>

            {onRemove && (
                <MediaButton icon={IoMdClose} tone="dark" size="xs" reveal
                    onClick={() => onRemove(index)}
                    className="absolute top-2 right-2 z-20"
                    aria-label={`Remove media ${index + 1}`} />
            )}
        </div>
    );
}

function DraggingPhotoOverlay({ url }: { url: string }) {
    return (
        <div className="relative h-32 w-32 rounded-xl overflow-hidden border opacity-80 cursor-grabbing bg-background">
            <MediaPreview url={url} alt="Dragging media" />
        </div>
    );
}

interface ImageReorderGridProps {
    images: string[];
    onReorder: (newImages: string[]) => void;
    onRemove?: (index: number) => void;
    children?: React.ReactNode;
}

export default function ImageReorderGrid({ images, onReorder, onRemove, children }: ImageReorderGridProps) {
    const [activeId, setActiveId] = useState<string | null>(null);

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 5,
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    const dndId = useId();

    const handleDragStart = (event: DragStartEvent) => {
        setActiveId(event.active.id as string);
    };

    const handleDragEnd = (event: DragEndEvent) => {
        setActiveId(null);
        const { active, over } = event;

        if (over && active.id !== over.id) {
            const oldIndex = images.indexOf(active.id as string);
            const newIndex = images.indexOf(over.id as string);
            const newArray = arrayMove(images, oldIndex, newIndex);
            onReorder(newArray);
        }
    };

    const handleDragCancel = () => {
        setActiveId(null);
    };

    return (
        <DndContext
            id={dndId}
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
        >
            <SortableContext items={images} strategy={rectSortingStrategy}>
                <div className="flex w-full flex-wrap gap-4">
                    {images.map((url, index) => (
                        <SortablePhotoItem
                            key={url}
                            id={url}
                            url={url}
                            index={index}
                            onRemove={onRemove}
                        />
                    ))}
                    {children}
                </div>
            </SortableContext>

            <DragOverlay adjustScale={true} zIndex={1000}>
                {activeId ? <DraggingPhotoOverlay url={activeId} /> : null}
            </DragOverlay>
        </DndContext>
    );
}
