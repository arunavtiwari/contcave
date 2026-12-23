import { useCallback, useState } from "react";

/** Plays a toggle's motion only for a press that really changed it: never on load, a login prompt or a cancelled change. */
export function useToggleMotion(on: boolean) {
    const [pressedFrom, setPressedFrom] = useState<boolean | null>(null);
    const markPressed = useCallback(() => setPressedFrom(on), [on]);

    return { moving: pressedFrom !== null && pressedFrom !== on, markPressed };
}
