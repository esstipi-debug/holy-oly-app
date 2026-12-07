import { describe, expect, it } from "vitest";
import { IsoDateSchema } from "./schemas";

describe("IsoDateSchema", () => {
  it("accepts real calendar dates", () => {
    expect(IsoDateSchema.safeParse("2026-04-01").success).toBe(true);
    expect(IsoDateSchema.safeParse("2028-02-29").success).toBe(true); // leap year
  });

  it("rejects impossible rollover dates like Feb 31 and month 99", () => {
    expect(IsoDateSchema.safeParse("2027-02-31").success).toBe(false);
    expect(IsoDateSchema.safeParse("2027-02-29").success).toBe(false); // non-leap year
    expect(IsoDateSchema.safeParse("2026-99-99").success).toBe(false);
    expect(IsoDateSchema.safeParse("2026-04-31").success).toBe(false);
  });
});
