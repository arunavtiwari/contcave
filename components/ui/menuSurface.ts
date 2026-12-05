export const MENU_OFFSET = 4;

export const menuSurface =
  "z-100002 overflow-hidden rounded-xl border border-border bg-background text-sm text-foreground data-[state=open]:animate-menu-in data-[state=closed]:animate-menu-out";

/** One choice in a Select or Combobox list; Radix marks the active row `data-highlighted`, cmdk `data-selected`. */
export const menuOption =
  "relative flex w-full cursor-pointer select-none items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm text-foreground outline-none pointer-coarse:min-h-11 data-highlighted:bg-muted data-[selected=true]:bg-muted aria-disabled:pointer-events-none aria-disabled:opacity-50";
