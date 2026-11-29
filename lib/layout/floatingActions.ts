export type FloatingActionsMode = "full" | "compact" | "hidden";

export type Box = { top: number; right: number; bottom: number; left: number };

export const FLOATING_CLEARANCE = 12;

export const FLOATING_OBSTACLE_ATTRIBUTE = "data-floating-obstacle";

const overlaps = (a: Box, b: Box, clearance: number) =>
    a.left < b.right + clearance &&
    b.left < a.right + clearance &&
    a.top < b.bottom + clearance &&
    b.top < a.bottom + clearance;

export function floatingActionsMode(
    stack: Box,
    widths: { full: number; compact: number },
    obstacles: readonly Box[],
    clearance = FLOATING_CLEARANCE
): FloatingActionsMode {
    const fits = (width: number) => {
        const box = { top: stack.top, right: stack.right, bottom: stack.bottom, left: stack.right - width };
        return obstacles.every((obstacle) => !overlaps(box, obstacle, clearance));
    };
    if (fits(widths.full)) return "full";
    if (fits(widths.compact)) return "compact";
    return "hidden";
}
