import { describe, expect, it } from "vitest";

import { toExportRows } from "@/components/admin/bookings/exportRows";
import { recordsToCsv } from "@/lib/csv";

describe("booking exports", () => {
  it("writes nested values as JSON and leaves the rest alone", () => {
    expect(toExportRows([{ id: "1", amount: 5, metadata: { by: "admin" }, url: null }])).toEqual([
      { id: "1", amount: 5, metadata: '{"by":"admin"}', url: null },
    ]);
    expect(recordsToCsv(toExportRows([{ breakdown: { net: 1 } }]))).not.toContain("[object Object]");
  });
});
