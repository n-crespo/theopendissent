import { describe, expect, it } from "vitest";
import { getAuthorName, timeAgo } from "../src/utils.ts";

describe("timeAgo", () => {
  it("formats past dates", () => {
    expect(timeAgo(new Date(Date.now() - 3 * 60 * 60 * 1000))).toBe(
      "3 hours ago",
    );
  });

  it("returns an empty string for an invalid date", () => {
    expect(timeAgo(new Date(1e300))).toBe("");
    expect(timeAgo(new Date(NaN))).toBe("");
  });
});

describe("getAuthorName", () => {
  it("keeps a normal name", () => {
    expect(getAuthorName("Alice")).toBe("Alice");
  });

  it("falls back to anonymous for a missing or non-string name", () => {
    for (const bad of [undefined, null, "", 42, { first: "A" }]) {
      expect(getAuthorName(bad)).toBe("Anonymous User");
    }
  });

  it("cuts an overlong name", () => {
    expect(getAuthorName("A".repeat(5000))).toHaveLength(100);
  });
});
