import { describe, expect, it } from "vitest";
import { isDisplayable } from "../src/utils.ts";

const post = {
  id: "p",
  authorDisplay: "A",
  postContent: "hi",
  timestamp: 1,
  replyCount: 0,
};

describe("isDisplayable", () => {
  it("accepts normal posts", () => {
    expect(isDisplayable(post)).toBe(true);
    expect(isDisplayable({ ...post, editedAt: 2 })).toBe(true);
  });

  it.each([
    { postContent: null },
    { authorDisplay: { a: 1 } },
    { timestamp: 1e300 },
    { editedAt: 1e300 },
  ])("rejects %j", (bad) => {
    expect(isDisplayable({ ...post, ...bad } as any)).toBe(false);
  });
});
