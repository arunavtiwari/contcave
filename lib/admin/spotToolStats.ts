import { TOOL_LABELS } from "@/lib/spot/toolSpecs";

export type ToolCallRow = { tool: string; calls: number; rejections: number; failures: number; totalMs: number };

export type ToolStat = { tool: string; label: string; calls: number; rejectedRate: number; errorRate: number; averageMs: number };


export function toolStats(rows: ToolCallRow[]): ToolStat[] {
    return rows
        .filter((row) => row.calls > 0)
        .map((row) => ({
            tool: row.tool,
            label: TOOL_LABELS[row.tool as keyof typeof TOOL_LABELS] ?? row.tool,
            calls: row.calls,
            rejectedRate: row.rejections / row.calls,
            errorRate: row.failures / row.calls,
            averageMs: Math.round(row.totalMs / row.calls),
        }))
        .sort((a, b) => b.calls - a.calls || a.tool.localeCompare(b.tool));
}
