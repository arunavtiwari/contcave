"use client";

import { format, startOfToday } from "date-fns";
import { useCallback, useEffect, useState } from "react";
import { IoCalendarOutline, IoTimeOutline, IoTrashOutline } from "react-icons/io5";
import { toast } from "sonner";

import { createBlockAction, deleteBlockAction, getBlocksAction } from "@/app/actions/listingActions";
import Button from "@/components/ui/Button";
import DatePicker from "@/components/ui/DatePicker";
import Input from "@/components/ui/Input";
import Select, { SelectOption } from "@/components/ui/Select";
const ALL_SETS_OPTION: SelectOption = { value: "all", label: "All sets" };

export interface ListingBlock {
    id: string;
    listingId: string;
    date: string | Date;
    startTime: string;
    endTime: string;
    setIds?: string[];
    reason?: string | null;
    createdAt?: string | Date;
}

import { TIME_SLOT_OPTIONS } from "@/constants/timeSlots";
import { ListingSet } from "@/types/set";

interface BlocksManagerProps {
    listingId: string;
    sets: ListingSet[];
}


export default function BlocksManager({ listingId, sets }: BlocksManagerProps) {
    const [blocks, setBlocks] = useState<ListingBlock[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isCreating, setIsCreating] = useState(false);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);


    const [newBlock, setNewBlock] = useState({
        date: format(new Date(), "yyyy-MM-dd"),
        startTime: "9:00 AM",
        endTime: "6:00 PM",
        setIds: [] as string[],
        reason: "",
    });

    const fetchBlocks = useCallback(async () => {
        try {
            setIsLoading(true);
            const data = await getBlocksAction(listingId);
            const formattedBlocks = (data || []).map(b => ({
                ...b,
                date: typeof b.date === "string" ? b.date : new Date(b.date).toISOString(),
                reason: b.reason || ""
            }));
            setBlocks(formattedBlocks as unknown as ListingBlock[]);
        } catch (_error) {
            toast.error("Failed to load blocks");
        } finally {
            setIsLoading(false);
        }
    }, [listingId]);

    useEffect(() => {
        fetchBlocks();
    }, [fetchBlocks]);

    const handleCreateBlock = async () => {
        try {
            setIsCreating(true);
            const res = await createBlockAction({ listingId, ...newBlock });
            if (res.success) {
                toast.success("Block created successfully");
                setNewBlock({
                    date: format(new Date(), "yyyy-MM-dd"),
                    startTime: "9:00 AM",
                    endTime: "6:00 PM",
                    setIds: [],
                    reason: "",
                });
                fetchBlocks();
            } else {
                toast.error(res.error || "Failed to create block");
            }
        } catch (_error: unknown) {
            toast.error("Failed to create block");
        } finally {
            setIsCreating(false);
        }
    };

    const handleDeleteBlock = async (blockId: string) => {
        try {
            const res = await deleteBlockAction({ listingId, blockId });
            if (res.success) {
                toast.success("Block removed");
                fetchBlocks();
            } else {
                toast.error(res.error || "Failed to remove block");
            }
        } catch (_error) {
            toast.error("Failed to remove block");
        }
    };

    const setOptions: SelectOption[] = [ALL_SETS_OPTION, ...sets.map((s) => ({ value: s.id, label: s.name }))];
    const selectedSets = newBlock.setIds.length > 0
        ? setOptions.filter((opt) => newBlock.setIds.includes(opt.value))
        : [ALL_SETS_OPTION];
    const changeSets = (selected: readonly SelectOption[] | null) => {
        const values = (selected ?? []).map((opt) => opt.value);
        const pickedAll = values.at(-1) === ALL_SETS_OPTION.value;
        setNewBlock({ ...newBlock, setIds: pickedAll ? [] : values.filter((value) => value !== ALL_SETS_OPTION.value) });
    };

    if (!mounted) return null;

    return (
        <div className="space-y-8">
            <div className="bg-muted/30 p-6 rounded-2xl border border-border">
                <h3 className="mb-4 text-lg font-semibold">Create a block</h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <DatePicker
                        id="blockDate"
                        label="Date"
                        value={newBlock.date}
                        onChange={(date) => setNewBlock({ ...newBlock, date })}
                        minDate={startOfToday()}
                        size="sm"
                    />

                    <div className="grid grid-cols-2 gap-2">
                        <Select
                            inputId="blockStart"
                            label="Start"
                            value={TIME_SLOT_OPTIONS.find(t => t.value === newBlock.startTime) || null}
                            onChange={(sel) => setNewBlock({ ...newBlock, startTime: sel?.value || "" })}
                            options={TIME_SLOT_OPTIONS}
                            size="sm"
                        />
                        <Select
                            inputId="blockEnd"
                            label="End"
                            value={TIME_SLOT_OPTIONS.find(t => t.value === newBlock.endTime) || null}
                            onChange={(sel) => setNewBlock({ ...newBlock, endTime: sel?.value || "" })}
                            options={TIME_SLOT_OPTIONS}
                            size="sm"
                        />
                    </div>

                    {sets.length > 0 && (
                        <div className="md:col-span-2">
                            <Select
                                inputId="blockSets"
                                label="Sets"
                                isMulti
                                isClearable={false}
                                options={setOptions}
                                value={selectedSets}
                                valueSummary={
                                    newBlock.setIds.length === 0
                                        ? ALL_SETS_OPTION.label
                                        : newBlock.setIds.length === 1
                                            ? selectedSets[0]?.label
                                            : `${newBlock.setIds.length} sets`
                                }
                                onChange={(selected) => changeSets(selected as readonly SelectOption[] | null)}
                                size="sm"
                            />
                        </div>
                    )}

                    <div className="md:col-span-2">
                        <Input
                            id="blockReason"
                            label="Reason"
                            type="text"
                            value={newBlock.reason}
                            onChange={(e) => setNewBlock({ ...newBlock, reason: e.target.value })}
                            placeholder="e.g. maintenance, personal use"
                            size="sm"
                        />
                    </div>
                </div>
                <Button
                    label="Create block"
                    onClick={handleCreateBlock}
                    disabled={isCreating}
                    loading={isCreating}
                    className="mt-6 w-full"
                />
            </div>

            <div className="space-y-4">
                <h3 className="text-lg font-semibold">Existing blocks</h3>
                {isLoading ? (
                    <div className="text-center py-8 text-muted-foreground">Loading blocks...</div>
                ) : blocks.length === 0 ? (
                    <div className="text-center py-8 text-muted-foreground border-2 border-dashed rounded-2xl">
                        No active blocks found
                    </div>
                ) : (
                    <div className="grid gap-3">
                        {blocks.map((block) => (
                            <div
                                key={block.id}
                                className="flex items-center justify-between p-4 border border-border rounded-xl bg-background hover: transition"
                            >
                                <div className="flex flex-col gap-1">
                                    <div className="font-medium flex items-center gap-2">
                                        <IoCalendarOutline size={16} className="text-muted-foreground" />
                                        {format(new Date(block.date), "PPP")}
                                    </div>
                                    <div className="text-sm text-muted-foreground flex items-center gap-2">
                                        <IoTimeOutline size={14} />
                                        {block.startTime} - {block.endTime}
                                    </div>
                                    {block.setIds && block.setIds.length > 0 && (
                                        <div className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full w-fit mt-1">
                                            {block.setIds.length} set(s) blocked
                                        </div>
                                    )}
                                    {block.reason && (
                                        <div className="text-sm text-muted-foreground italic mt-1">
                                            "{block.reason}"
                                        </div>
                                    )}
                                </div>
                                <Button
                                    variant="ghost"
                                    icon={IoTrashOutline}
                                    onClick={() => handleDeleteBlock(block.id)}
                                    className="text-danger-text hover:bg-destructive/10"
                                    aria-label="Delete block"
                                />
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
