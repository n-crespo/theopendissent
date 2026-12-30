import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  RulesTestEnvironment,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { wipeUserData } from "../functions/index.js";

const PROJECT_ID = "the-open-dissent-prod";
const DB_NAME = "the-open-dissent-prod-default-rtdb";

let testEnv: RulesTestEnvironment;

describe("Account Deletion Logic (wipeUserData)", () => {
  beforeAll(async () => {
    const rules = readFileSync(
      resolve(process.cwd(), "database.rules.json"),
      "utf8",
    );
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      database: { host: "127.0.0.1", port: 9000, rules },
    });
  });

  afterAll(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearDatabase();
  });

  it("wipes all user data completely based on their profile indexes", async () => {
    const uid = "delete_me_user";
    const postId = "my_post_1";
    const replyId = "my_reply_1";
    const subReplyId = "my_subreply_1";

    // 1. Seed the database with Admin privileges (rules disabled)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.database(`http://127.0.0.1:9000?ns=${DB_NAME}`);

      const seedData = {
        // User's root profile
        [`users/${uid}/posts/${postId}`]: true,
        [`users/${uid}/replies/some_other_post/${replyId}`]: true,
        [`users/${uid}/subreplies/some_other_post/some_other_reply/${subReplyId}`]: true,
        [`users/${uid}/notifications/notif_1`]: { type: "reply" },

        // The actual content
        [`posts/${postId}`]: { postContent: "Hello world" },
        [`replies/some_other_post/${replyId}`]: { postContent: "My reply" },
        [`subreplies/some_other_post/some_other_reply/${subReplyId}`]: {
          postContent: "My subreply",
        },
      };

      await db.ref("/").update(seedData);
    });

    // 2. Call the wipeUserData function (using an admin context mock)
    await testEnv.withSecurityRulesDisabled(async (context) => {
      // Cast the test context database to any to bypass strict admin types
      const mockAdminDb = context.database(
        `http://127.0.0.1:9000?ns=${DB_NAME}`,
      ) as any;
      await wipeUserData(uid, mockAdminDb);
    });

    // 3. Verify the data is completely gone
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.database(`http://127.0.0.1:9000?ns=${DB_NAME}`);

      const userSnap = await db.ref(`users/${uid}`).once("value");
      expect(userSnap.exists()).toBe(false);

      const postSnap = await db.ref(`posts/${postId}`).once("value");
      expect(postSnap.exists()).toBe(false);

      const replySnap = await db
        .ref(`replies/some_other_post/${replyId}`)
        .once("value");
      expect(replySnap.exists()).toBe(false);

      const subReplySnap = await db
        .ref(`subreplies/some_other_post/some_other_reply/${subReplyId}`)
        .once("value");
      expect(subReplySnap.exists()).toBe(false);
    });
  });

  it("does nothing if the user does not exist", async () => {
    // Should safely execute without errors
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const mockAdminDb = context.database(
        `http://127.0.0.1:9000?ns=${DB_NAME}`,
      ) as any;
      await wipeUserData("ghost_user", mockAdminDb);
    });
  });

  /** seeds the database, runs a keep-content deletion, and returns the result */
  const anonymize = async (uid: string, seedData: Record<string, unknown>) => {
    let result: any;
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.database(
        `http://127.0.0.1:9000?ns=${DB_NAME}`,
      ) as any;
      await db.ref("/").update(seedData);
      await wipeUserData(uid, db, false);
      result = (await db.ref("/").once("value")).val();
    });
    return result;
  };

  it("replaces the name on kept posts, replies and sub-replies", async () => {
    const uid = "keep_content_user";
    const item = { postContent: "Hello", authorDisplay: "Real Name" };

    const db = await anonymize(uid, {
      [`users/${uid}/createdAt`]: 1,
      [`users/${uid}/email`]: "test@test.com",
      [`users/${uid}/displayName`]: "Real Name",
      [`users/${uid}/notifications/notif_1`]: { type: "reply" },
      [`users/${uid}/posts/p1`]: true,
      [`users/${uid}/replies/other/r1`]: true,
      [`users/${uid}/subreplies/other/reply/s1`]: true,
      "posts/p1": item,
      "replies/other/r1": item,
      "subreplies/other/reply/s1": item,
    });

    const kept = { postContent: "Hello", authorDisplay: "Anonymous User" };
    expect(db.posts.p1).toEqual(kept);
    expect(db.replies.other.r1).toEqual(kept);
    expect(db.subreplies.other.reply.s1).toEqual(kept);

    // the user node and its indexes stay; the personal data goes
    expect(db.users[uid]).toEqual({
      createdAt: 1,
      posts: { p1: true },
      replies: { other: { r1: true } },
      subreplies: { other: { reply: { s1: true } } },
    });
  });

  it("leaves anonymous items and other people's content unchanged", async () => {
    const uid = "mixed_user";
    const anonymous = { postContent: "Hi", authorDisplay: "Anonymous User" };
    const unnamed = { postContent: "Old post without a name" };
    const content = {
      posts: {
        anon: anonymous,
        unnamed,
        someone_else: { postContent: "Hi", authorDisplay: "Other Person" },
      },
      replies: { other: { anon: anonymous } },
      subreplies: { other: { reply: { anon: anonymous } } },
    };

    const db = await anonymize(uid, {
      [`users/${uid}/posts`]: { anon: true, unnamed: true },
      [`users/${uid}/replies/other/anon`]: true,
      [`users/${uid}/subreplies/other/reply/anon`]: true,
      ...content,
    });

    expect(db.posts.anon).toEqual(anonymous);
    expect(db.posts.unnamed).toEqual(unnamed);
    expect(db.posts.someone_else).toEqual(content.posts.someone_else);
    expect(db.replies.other.anon).toEqual(anonymous);
    expect(db.subreplies.other.reply.anon).toEqual(anonymous);
  });

  it("does not recreate content that is already gone", async () => {
    const uid = "stale_index_user";

    const db = await anonymize(uid, {
      [`users/${uid}/posts/gone`]: true,
      [`users/${uid}/replies/other/gone`]: true,
      [`users/${uid}/subreplies/other/reply/gone`]: true,
    });

    expect(db.posts?.gone).toBeUndefined();
    expect(db.replies?.other?.gone).toBeUndefined();
    expect(db.subreplies?.other?.reply?.gone).toBeUndefined();
  });
});
