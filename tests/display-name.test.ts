import { describe, expect, it } from "vitest";
import { useAdminEmulator } from "./helpers.ts";

const DB_URL = "http://127.0.0.1:9000";
const DB_NAMESPACE = "demo-display-name-test";

useAdminEmulator(DB_NAMESPACE);
const { beforecreated, beforesignedin } = await import("../functions/index.js");

const authEvent = (uid: string, displayName: string) =>
  ({ data: { uid, email: "test@ucla.edu", displayName } }) as any;

const readStoredName = async (uid: string) => {
  const url = `${DB_URL}/users/${uid}/displayName.json?ns=${DB_NAMESPACE}`;
  const res = await fetch(url, { headers: { Authorization: "Bearer owner" } });
  return res.json();
};

describe("account display names", () => {
  it.each([
    {
      title: "keeps a normal name",
      uid: "normal",
      name: "Test User",
      expected: "Test User",
    },
    {
      title: "shortens a name over 100",
      uid: "long",
      name: "a".repeat(101),
      expected: "a".repeat(100),
    },
    {
      title: "drops an emoji the limit would split",
      uid: "split",
      name: "a".repeat(99) + "😀",
      expected: "a".repeat(99),
    },
  ])("$title on account creation", async ({ uid, name, expected }) => {
    const result = await beforecreated.run(authEvent(uid, name));

    expect(result).toEqual({ displayName: expected });
    expect(await readStoredName(uid)).toBe(expected);
  });

  it("shortens an existing account's name on sign-in", async () => {
    const result = await beforesignedin.run(
      authEvent("existing", "a".repeat(101)),
    );

    expect(result).toEqual({ displayName: "a".repeat(100) });
  });
});
