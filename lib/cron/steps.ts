type Step = [name: string, run: () => Promise<unknown>];

/** Runs every step in order even when one throws, then fails the job naming the steps that did, so it is logged and retried. */
export async function runEveryStep(steps: Step[]) {
  const results: Record<string, unknown> = {};
  const failures: string[] = [];
  for (const [name, run] of steps) {
    try {
      results[name] = await run();
    } catch (error) {
      console.error(`[Job] ${name} failed`, error);
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures.length > 0) throw new Error(`${failures.length} of ${steps.length} steps failed. ${failures.join("; ")}`);
  return results;
}
