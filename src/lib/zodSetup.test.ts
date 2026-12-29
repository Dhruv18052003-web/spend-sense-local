import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import "./zodSetup";

describe("zod setup", () => {
  it("does not try to build code at runtime (our security policy forbids it)", () => {
    expect(z.core.globalConfig.jitless).toBe(true);
    const original = globalThis.Function;
    const spy = vi.fn(original);
    vi.stubGlobal("Function", spy);
    try {
      z.object({ a: z.string(), b: z.number().nullable() }).parse({ a: "x", b: null });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(spy).not.toHaveBeenCalled();
  });
});
