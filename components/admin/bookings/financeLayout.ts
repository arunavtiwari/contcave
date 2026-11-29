export const OWNER_ROW_LAYOUT = {
  toolbar: "flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between",
  row: "flex flex-col gap-2 p-2 xl:flex-row xl:items-center xl:gap-4 xl:pr-4",
  trigger: "flex min-h-11 w-full min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left",
  summary: "flex min-w-0 flex-1 flex-col gap-1 md:grid md:grid-cols-[minmax(0,1fr)_5.5rem_6.5rem_8rem] md:items-center md:gap-4",
  stats: "flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground md:contents md:text-sm",
  actions: "flex flex-wrap items-center gap-2 pb-2 pl-9 xl:w-[26rem] xl:justify-end xl:pb-0 xl:pl-0",
} as const;
