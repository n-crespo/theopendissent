import { describe, expect, it, vi } from "vitest";
import { beforecreated, beforesignedin } from "../functions/index.js";

// functions/index.ts reads these on import, so they have to be set first
const { DB_URL, DB_NAMESPACE } = vi.hoisted(() => {
  const DB_URL = "http://127.0.0.1:9000";
  // a namespace of its own, so test files clearing the default one can't interfere
  const DB_NAMESPACE = "display-name-test";

  process.env.FIREBASE_DATABASE_EMULATOR_HOST = "127.0.0.1:9000";
  process.env.FIREBASE_CONFIG = JSON.stringify({
    projectId: "the-open-dissent-prod",
    databaseURL: `${DB_URL}?ns=${DB_NAMESPACE}`,
  });

  return { DB_URL, DB_NAMESPACE };
});

const authEvent = (uid: string, displayName: string) =>
  ({ data: { uid, email: "test@ucla.edu", displayName } }) as any;

const readStoredName = async (uid: string) => {
  const url = `${DB_URL}/users/${uid}/displayName.json?ns=${DB_NAMESPACE}`;
  const res = await fetch(url, { headers: { Authorization: "Bearer owner" } });
  return res.json();
};

const cases = [
  {
    title: "keeps a normal name",
    uid: "normal",
    name: "Test User",
    expected: "Test User",
  },
  {
    title: "keeps a name of exactly 100",
    uid: "limit",
    name: "a".repeat(100),
    expected: "a".repeat(100),
  },
  {
    title: "shortens a name over 100",
    uid: "long",
    name: "a".repeat(101),
    expected: "a".repeat(100),
  },
  {
    title: "keeps an emoji that ends at 100",
    uid: "fits",
    name: "a".repeat(98) + "😀b",
    expected: "a".repeat(98) + "😀",
  },
  {
    title: "drops an emoji the limit would split",
    uid: "split",
    name: "a".repeat(99) + "😀",
    expected: "a".repeat(99),
  },
];

describe("account display names", () => {
  it.each(cases)(
    "$title on account creation",
    async ({ uid, name, expected }) => {
      const result = await beforecreated.run(authEvent(uid, name));

      expect(result).toEqual({ displayName: expected });
      expect(await readStoredName(uid)).toBe(expected);
    },
  );

  it.each(cases)("$title on sign-in", async ({ uid, name, expected }) => {
    const result = await beforesignedin.run(authEvent(uid, name));

    expect(result).toEqual({ displayName: expected });
  });
});
