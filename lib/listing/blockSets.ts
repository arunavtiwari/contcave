export const ALL_SETS = "all";

/**
 * The next set selection for a block after a row is clicked. An empty list means every set,
 * so picking each set one by one is the same as picking "All sets", and a block never ends up with no sets.
 */
export function toggleBlockSet(setIds: readonly string[], allIds: readonly string[], clicked: string): string[] {
  if (clicked === ALL_SETS) return [];
  const current = setIds.length === 0 ? allIds : setIds;
  const next = current.includes(clicked) ? current.filter((id) => id !== clicked) : [...current, clicked];
  if (next.length === 0) return [...setIds];
  return allIds.every((id) => next.includes(id)) ? [] : next;
}

/** One line for the closed picker: "All sets", the set's name, or "2 sets". */
export function blockSetsSummary(setIds: readonly string[], names: ReadonlyMap<string, string>): string {
  if (setIds.length === 0) return "All sets";
  if (setIds.length === 1) return names.get(setIds[0]) ?? "1 set";
  return `${setIds.length} sets`;
}
