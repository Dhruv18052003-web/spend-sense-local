import { describe, expect, it } from "vitest";
import { buildCsp, OPENAI_ORIGIN } from "./csp";

const parse = (csp: string) =>
  Object.fromEntries(csp.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]));

describe("Content Security Policy", () => {
  const csp = parse(buildCsp());

  it("blocks everything by default", () => {
    expect(csp["default-src"]).toEqual(["'none'"]);
  });

  it("allows scripts only from the app itself, with no inline or eval", () => {
    expect(csp["script-src"]).toEqual(["'self'"]);
    expect(buildCsp()).not.toMatch(/unsafe-inline|unsafe-eval/);
  });

  it("lets the page talk only to itself and OpenAI (the only place the key may go)", () => {
    expect(csp["connect-src"]).toEqual(["'self'", OPENAI_ORIGIN]);
  });

  it("allows no plugins, frames, forms or base tag tricks", () => {
    expect(csp["base-uri"]).toEqual(["'none'"]);
    expect(csp["form-action"]).toEqual(["'none'"]);
    expect(csp["frame-src"]).toBeUndefined(); // falls back to default-src 'none'
  });

  it("allows what the installable app needs", () => {
    expect(csp["manifest-src"]).toEqual(["'self'"]);
    expect(csp["worker-src"]).toEqual(["'self'"]);
  });
});
