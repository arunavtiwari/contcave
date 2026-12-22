import { beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/lib/prismadb", () => ({ default: { maintenanceJobLog: { create } } }));

const { processAndRecordMaintenanceJob } = await import("@/lib/maintenance/logger");

const run = (result: unknown, error?: unknown) => processAndRecordMaintenanceJob("auto-complete", Date.now(), result, error);
const logged = () => create.mock.calls[0][0].data;

describe("processAndRecordMaintenanceJob", () => {
  beforeEach(() => create.mockReset().mockResolvedValue({}));

  it("does not log a run that changed nothing", async () => {
    expect(await run([{ id: "1", status: "skipped" }])).toMatchObject({ success: true, itemsModified: 0 });
    expect(create).not.toHaveBeenCalled();
  });

  it("records which item failed, counts only real changes and asks for a retry", async () => {
    const summary = await run([{ id: "1", status: "completed" }, { id: "2", status: "failed", error: "boom" }]);
    expect(summary).toMatchObject({ success: false, itemsProcessed: 2, itemsModified: 1 });
    expect(logged()).toMatchObject({ status: "PARTIAL", error: "1 item(s) failed: boom" });
    expect(logged().details).toContainEqual({ id: "2", status: "failed", error: "boom" });
  });

  it("marks a run where everything failed as failed", async () => {
    await run([{ id: "1", ok: false }]);
    expect(logged()).toMatchObject({ status: "FAILED", itemsModified: 0 });
  });

  it("reads grouped results and keeps the group name", async () => {
    await run({ nudges: [{ id: "1", status: "sent" }], charges: [{ chargeId: "2", status: "skipped" }] });
    expect(logged()).toMatchObject({ itemsProcessed: 2, itemsModified: 1, details: [{ id: "1", status: "sent", source: "nudges" }] });
  });

  it("logs a thrown error", async () => {
    expect(await run(null, new Error("db down"))).toMatchObject({ success: false, error: "db down" });
    expect(logged()).toMatchObject({ status: "FAILED", details: [{ error: "db down" }] });
  });
});
