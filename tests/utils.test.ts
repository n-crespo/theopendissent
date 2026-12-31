import { describe, expect, it } from "vitest";
import { isDisplayable } from "../src/utils.ts";

const post = { id: "p", postContent: "hi", timestamp: 1, replyCount: 0 };

describe("isDisplayable", () => {
  it("accepts normal posts, and old ones with no name or dates", () => {
    expect(isDisplayable({ ...post, authorDisplay: "A", editedAt: 2 })).toBe(
      true,
    );
    expect(isDisplayable({ id: "p", postContent: "hi" } as any)).toBe(true);
  });

  it.each([
    { postContent: null },
    { postContent: { a: 1 } },
    { authorDisplay: { a: 1 } },
    { authorDisplay: 42 },
    { timestamp: 1e300 },
    { editedAt: 1e300 },
    { editedAt: "yesterday" },
  ])("rejects %j", (bad) => {
    expect(isDisplayable({ ...post, ...bad } as any)).toBe(false);
  });
});
