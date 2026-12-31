require("firebase-functions/logger/compat");
import { createHash } from "node:crypto";
import { onValueCreated, onValueDeleted, onValueWritten } from "firebase-functions/v2/database";
import { onCall, HttpsError, onRequest } from "firebase-functions/v2/https";
import {
  AuthBlockingEvent,
  beforeUserCreated,
  beforeUserSignedIn,
} from "firebase-functions/v2/identity";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getDatabase, Reference, DataSnapshot, Database } from "firebase-admin/database";
import { defineString } from "firebase-functions/params";

initializeApp();

const isEmulator = process.env.FUNCTIONS_EMULATOR === "true";
const DOMAIN = isEmulator ? "http://localhost:5173" : "https://theopendissent.com";
const DEFAULT_IMAGE = `${DOMAIN}/favicon.jpg`;
const LARGE_IMAGE = `${DOMAIN}/og-image.jpg`;

const escapeHtml = (unsafe: string) => {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
};

/** Query params can be repeated or nested, so take the first string or nothing. */
const getStringParam = (value: unknown): string | undefined => {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first : undefined;
};

const SHARE_REDIRECT_SCRIPT = "window.location.href = document.getElementById('discussion').href;";
const SHARE_REDIRECT_HASH = createHash("sha256").update(SHARE_REDIRECT_SCRIPT).digest("base64");
// allows only the redirect script by its hash, so that script can't contain page data
const SHARE_CSP = [
  "default-src 'none'",
  `script-src 'sha256-${SHARE_REDIRECT_HASH}'`,
  // the icon is requested from DOMAIN, which redirects to the www host serving this page
  `img-src 'self' ${DOMAIN}`,
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** * Helper: Fetches the metadata from authorLookup to find the owner
 * and the exact path of any content ID.
 */
const getLookupData = async (id: string) => {
  const snap = await getDatabase().ref(`authorLookup/${id}`).once("value");
  return snap.exists() ? snap.val() : null;
};

/**
 * Uses authorLookup routing data to return a direct reference.
 * No more searching/fallback required.
 */
const getContentRef = async (id: string): Promise<Reference | null> => {
  const meta = await getLookupData(id);
  if (!meta) return null;

  const db = getDatabase();
  switch (meta.type) {
    case "post":
      return db.ref(`posts/${id}`);
    case "reply":
      return db.ref(`replies/${meta.postId}/${id}`);
    case "subreply":
      return db.ref(`subreplies/${meta.postId}/${meta.replyId}/${id}`);
    default:
      return null;
  }
};

// delete replies in batches to avoid thundering herd
const deleteRepliesInBatches = async (postId: string) => {
  const db = getDatabase();
  const repliesRef = db.ref(`replies/${postId}`);

  while (true) {
    // Get a small chunk of reply IDs
    const snapshot = await repliesRef.limitToFirst(100).once("value");

    if (!snapshot.exists()) {
      break;
    }

    const updates: Record<string, null> = {};
    snapshot.forEach((child: DataSnapshot) => {
      if (child.key) updates[child.key] = null;
    });

    // Delete this batch
    await repliesRef.update(updates);

    // add a small delay to let CPU/Network breathe
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
};

/*
 * Shared helper to synchronize a parent's replyCount.
 * Safely guards against ghost-node creation during cascading deletes
 * by running the transaction on the parent node and aborting if it doesn't exist.
 */
const syncReplyCount = async (
  parentRef: Reference,
  created: boolean,
  deleted: boolean,
  parentIdLog: string,
) => {
  if (!created && !deleted) return null;
  const increment = created ? 1 : -1;

  // Check if the parent actually exists before starting the transaction
  const snapshot = await parentRef.once("value");
  if (!snapshot.exists()) {
    console.warn(`Skipping count sync: Parent ${parentIdLog} does not exist.`);
    return null;
  }

  try {
    return parentRef.transaction((parent) => {
      // If parent is null here, it's just the transaction initializing.
      // We already verified existence above, so we can safely provide a fallback
      // or wait for the second execution of the callback.
      if (parent === null) return parent;

      const currentCount = parent.replyCount || 0;
      parent.replyCount = Math.max(0, currentCount + increment);
      return parent;
    });
  } catch (error) {
    console.error(`counter sync failed for parent ${parentIdLog}:`, error);
    return null;
  }
};

/**
 * updates the replyCount on the parent (Post or Reply) when replies are created/deleted.
 */
export const updateReplyCount = onValueWritten("/replies/{parentId}/{replyId}", async (event) => {
  const { parentId } = event.params;

  // determine exactly what changed
  const created = event.data.after.exists() && !event.data.before.exists();
  const deleted = !event.data.after.exists() && event.data.before.exists();

  if (!created && !deleted) return null;

  const parentRef = await getContentRef(parentId);
  if (!parentRef) {
    console.warn(`orphaned reply: parent ${parentId} not found.`);
    return null;
  }

  return syncReplyCount(parentRef, created, deleted, parentId);
});

const WHITELISTED_EMAILS_PARAM = defineString("WHITELISTED_EMAILS");
const getWhitelistedEmails = (): string[] => {
  // defineString picks up the value injected during firebase deploy
  const rawValue = WHITELISTED_EMAILS_PARAM.value() || "";

  // console.log(`debug: raw whitelist string is: "${rawValue}"`);

  if (!rawValue) return [];
  return rawValue.split(",").map((email) => email.trim().toLowerCase());
};

/*
 * Validates that the signing-in user has a legitimate UCLA-affiliated email.
 * This includes students (@g.ucla.edu), faculty (@ucla.edu), and departments (@cs.ucla.edu).
 */
const uclaOnlyAuth = (event: AuthBlockingEvent): void => {
  const user = event.data;
  const email = (user?.email || "no-email").toLowerCase().trim();

  console.log(`checking authorization for: [${email}]`);

  // allow whitelisted
  if (getWhitelistedEmails().includes(email)) {
    console.log(`auth permitted via whitelist for: ${email}`);
    return;
  }

  const domain = email.split("@")[1];
  const isUcla = domain === "ucla.edu" || domain.endsWith(".ucla.edu");

  if (!isUcla) {
    console.error(`auth blocked for: ${email}`);
    throw new HttpsError("permission-denied", "Only UCLA-affiliated emails are allowed.");
  }

  // console.log(`auth permitted for: ${email}`);
};

// keep in sync with the authorDisplay limit in database.rules.json and src/utils.ts
const MAX_DISPLAY_NAME_LENGTH = 100;

const shortenDisplayName = (name: string): string =>
  name.length <= MAX_DISPLAY_NAME_LENGTH
    ? name
    : name
        .slice(0, MAX_DISPLAY_NAME_LENGTH)
        // the cut can leave half of an emoji behind
        .replace(/[\uD800-\uDBFF]$/, "")
        .trimEnd();

export const beforecreated = beforeUserCreated(async (event) => {
  uclaOnlyAuth(event);
  const user = event.data;
  const displayName = user?.displayName && shortenDisplayName(user.displayName);

  const newUserProfile = {
    email: user?.email,
    displayName,
    createdAt: Date.now(),
  };
  await getDatabase().ref(`users/${user?.uid}`).set(newUserProfile);

  // the app posts under the Auth name, not the stored profile's
  return displayName ? { displayName } : {};
});

export const beforesignedin = beforeUserSignedIn((event) => {
  uclaOnlyAuth(event);
  // covers accounts created before names were shortened
  const name = event.data?.displayName;
  return name ? { displayName: shortenDisplayName(name) } : {};
});

/**
 * Cleanup for top-level posts.
 */
export const onPostDeletedCleanup = onValueDeleted("/posts/{postId}", async (event) => {
  const { postId } = event.params;
  const db = getDatabase();

  // Clean up author lookup
  await db.ref(`authorLookup/${postId}`).remove();

  const postData = event.data.val();
  if (!postData) return;

  if ((postData.replyCount || 0) < 100) {
    await db.ref(`replies/${postId}`).remove();
  } else {
    await deleteRepliesInBatches(postId);
  }
});

/**
 * Cleanup for sub-replies (Added this trigger for completeness)
 */
export const onSubReplyDeletedCleanup = onValueDeleted(
  "/subreplies/{postId}/{replyId}/{subReplyId}",
  async (event) => {
    const { postId, replyId, subReplyId } = event.params;
    const db = getDatabase();

    const meta = await getLookupData(subReplyId);
    if (meta) {
      const updates: Record<string, null> = {};
      updates[`authorLookup/${subReplyId}`] = null;
      updates[`users/${meta.uid}/subreplies/${postId}/${replyId}/${subReplyId}`] = null;
      await db.ref().update(updates);
    }
  },
);

/**
 * Cleanup for individual replies.
 */
export const onReplyDeletedCleanup = onValueDeleted(
  "/replies/{parentId}/{replyId}",
  async (event) => {
    const { parentId, replyId } = event.params;
    const db = getDatabase();

    const meta = await getLookupData(replyId);

    const updates: Record<string, null> = {};
    if (meta) {
      updates[`authorLookup/${replyId}`] = null;
      updates[`users/${meta.uid}/replies/${parentId}/${replyId}`] = null;
    }

    // Instead of a separate .remove(), just add it to the atomic update
    updates[`subreplies/${parentId}/${replyId}`] = null;

    return db.ref().update(updates);
  },
);

/**
 * Manages the subReplyCount counter on parent reply when sub-replies are created or deleted.
 */
export const updateSubReplyCount = onValueWritten(
  "/subreplies/{parentPostId}/{parentReplyId}/{subReplyId}",
  async (event) => {
    const { parentPostId, parentReplyId } = event.params;
    const db = getDatabase();

    const created = event.data.after.exists() && !event.data.before.exists();
    const deleted = !event.data.after.exists() && event.data.before.exists();

    const parentReplyRef = db.ref(`replies/${parentPostId}/${parentReplyId}`);
    return syncReplyCount(parentReplyRef, created, deleted, parentReplyId);
  },
);

/**
 * Serves dynamic HTML with Open Graph tags for iMessage/Social previews.
 * Usage: https://site.com/share?s=<postId>&p=<parentId>&r=<rootId>
 */
export const sharePost = onRequest(async (req, res) => {
  const postId = getStringParam(req.query.s);
  const parentId = getStringParam(req.query.p);
  const rootId = getStringParam(req.query.r);

  // a slash would make the lookup point somewhere other than a single post or reply
  const hasPath = [postId, parentId, rootId].some((id) => id?.includes("/"));
  if (!postId || hasPath) return res.redirect(DOMAIN);

  try {
    // added rootId to support sub-reply lookups
    const contentRef =
      rootId && parentId
        ? getDatabase().ref(`subreplies/${rootId}/${parentId}/${postId}`)
        : parentId
          ? getDatabase().ref(`replies/${parentId}/${postId}`)
          : getDatabase().ref(`posts/${postId}`);
    const snapshot = await contentRef?.once("value");
    const data = snapshot?.val();

    if (!data) return res.redirect(DOMAIN);

    // split by character, so an emoji is never cut in half
    const content = Array.from(
      String(data.postContent || "View this discussion on The Open Dissent."),
    );

    // prepare author ID
    const authorDisplay = data.authorDisplay || "Anonymous User";

    const maxLength = 300;
    const contentPreview =
      content.slice(0, maxLength).join("") + (content.length > maxLength ? "..." : "");

    const pageTitle = escapeHtml(`@${authorDisplay} on TheOpenDissent.com`);
    // escape after cutting, so an entity is never cut in half
    const pageDescription = escapeHtml(`“${contentPreview}”`);

    // added rootId to shareUrl to maintain metadata on re-shares
    const shareUrl = new URL("/share", DOMAIN);
    shareUrl.searchParams.set("s", postId);
    if (parentId) shareUrl.searchParams.set("p", parentId);
    if (rootId) shareUrl.searchParams.set("r", rootId);
    const shareHref = escapeHtml(shareUrl.href);

    const pageId = parentId ? rootId || parentId : postId;
    const appUrl = new URL(`/post/${encodeURIComponent(pageId)}`, DOMAIN);
    if (rootId && parentId) {
      appUrl.searchParams.set("reply", parentId);
      appUrl.searchParams.set("subreply", postId);
    } else if (parentId) {
      appUrl.searchParams.set("reply", postId);
    }

    const html = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="utf-8">
        <title>${pageTitle}</title>

        <link rel="icon" href="${DEFAULT_IMAGE}" />
        <link rel="apple-touch-icon" href="${DEFAULT_IMAGE}" />

        <link rel="alternate" type="application/activity+json" href="${shareHref}" />

        <meta property="og:type" content="article" />
        <meta property="og:site_name" content="The Open Dissent" />
        <meta property="og:url" content="${shareHref}" />

        <meta property="og:title" content="${pageTitle}" />
        <meta property="og:description" content="${pageDescription}" />

        <meta property="og:image" content="${LARGE_IMAGE}" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="628" />

        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="${pageTitle}" />
        <meta name="twitter:description" content="${pageDescription}" />
        <meta name="twitter:image" content="${LARGE_IMAGE}" />
      </head>
      <body>
        <p>Redirecting to discussion...</p>
        <a id="discussion" href="${escapeHtml(appUrl.href)}">Continue to discussion</a>
        <script>${SHARE_REDIRECT_SCRIPT}</script>
      </body>
      </html>
    `;

    res.set("Content-Security-Policy", SHARE_CSP);
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Cache-Control", "public, max-age=3600, s-maxage=3600");
    res.send(html);
  } catch (error) {
    console.error("Error serving share meta:", error);
    res.redirect(DOMAIN);
  }
});

/**
 * Automatically creates or updates a notification for the post owner when a new reply is created.
 */
export const onReplyCreatedNotification = onValueCreated(
  "/replies/{parentId}/{replyId}",
  async (event) => {
    const { parentId, replyId } = event.params;
    const replyData = event.data.val();
    const db = getDatabase();

    if (!replyData) return null;

    try {
      // Get the author of the NEW reply
      const replyMeta = await getLookupData(replyId);
      const replyAuthorId = replyMeta?.uid;

      // Get the author of the PARENT content (Post or Reply)
      const parentMeta = await getLookupData(parentId);
      const ownerId = parentMeta?.uid;

      // Don't notify if parent doesn't exist or user is replying to self
      if (!ownerId || ownerId === replyAuthorId) return null;

      const notifRef = db.ref(`users/${ownerId}/notifications/${parentId}`);
      const now = Date.now();

      return notifRef.transaction((current) => {
        const base = current || {
          type: "reply",
          count: 0,
          createdAt: now,
          isRead: false,
        };
        return {
          ...base,
          count: base.count + 1,
          latestReplyId: replyId,
          isRead: false,
          updatedAt: now,
        };
      });
    } catch (error) {
      console.error(`Notification failed for reply ${replyId}:`, error);
      return null;
    }
  },
);

/**
 * Automatically creates or updates a notification for the direct reply owner
 * when a new sub-reply is created.
 */
export const onSubReplyCreatedNotification = onValueCreated(
  "/subreplies/{parentPostId}/{parentReplyId}/{subReplyId}",
  async (event) => {
    const { parentPostId, parentReplyId, subReplyId } = event.params;
    const db = getDatabase();

    try {
      const subReplyMeta = await getLookupData(subReplyId);
      const parentReplyMeta = await getLookupData(parentReplyId);

      const replyAuthorId = subReplyMeta?.uid;
      const ownerId = parentReplyMeta?.uid;

      if (!ownerId || ownerId === replyAuthorId) return null;

      const notifRef = db.ref(`users/${ownerId}/notifications/${parentReplyId}`);
      const now = Date.now();

      return notifRef.transaction((current) => {
        const base = current || {
          type: "reply",
          count: 0,
          createdAt: now,
          isRead: false,
        };
        return {
          ...base,
          count: base.count + 1,
          latestReplyId: subReplyId,
          parentPostId,
          isRead: false,
          updatedAt: now,
        };
      });
    } catch (error) {
      console.error(`Notification failed for sub-reply ${subReplyId}:`, error);
      return null;
    }
  },
);

const ANONYMOUS_NAME = "Anonymous User";

export const wipeUserData = async (uid: string, db: Database, deleteContent: boolean = true) => {
  const userSnap = await db.ref(`users/${uid}`).once("value");
  const userData = userSnap.val();

  if (!userData) {
    console.log(`no user data found for deleted auth user: ${uid}`);
    return;
  }

  const updates: Record<string, any> = {};

  if (deleteContent) {
    // Wipe the user's profile, indexes, and notifications
    updates[`users/${uid}`] = null;

    // Queue top-level posts for deletion
    if (userData.posts) {
      Object.keys(userData.posts).forEach((postId) => {
        updates[`posts/${postId}`] = null;
      });
    }

    // Queue replies for deletion
    if (userData.replies) {
      Object.entries(userData.replies).forEach(([postId, replies]) => {
        Object.keys(replies as object).forEach((replyId) => {
          updates[`replies/${postId}/${replyId}`] = null;
        });
      });
    }

    // Queue sub-replies for deletion
    if (userData.subreplies) {
      Object.entries(userData.subreplies).forEach(([postId, replyGroup]) => {
        Object.entries(replyGroup as object).forEach(([replyId, subReplies]) => {
          Object.keys(subReplies as object).forEach((subReplyId) => {
            updates[`subreplies/${postId}/${replyId}/${subReplyId}`] = null;
          });
        });
      });
    }
  } else {
    console.log(`Anonymizing content for user ${uid}...`);

    // Scrub PII from the user profile but keep the node and indexes intact
    updates[`users/${uid}/email`] = null;
    updates[`users/${uid}/displayName`] = null;
    updates[`users/${uid}/notifications`] = null;

    const contentPaths: string[] = [];

    Object.keys(userData.posts ?? {}).forEach((postId) => {
      contentPaths.push(`posts/${postId}`);
    });

    Object.entries(userData.replies ?? {}).forEach(([postId, replies]) => {
      Object.keys(replies as object).forEach((replyId) => {
        contentPaths.push(`replies/${postId}/${replyId}`);
      });
    });

    Object.entries(userData.subreplies ?? {}).forEach(([postId, replyGroup]) => {
      Object.entries(replyGroup as object).forEach(([replyId, subReplies]) => {
        Object.keys(subReplies as object).forEach((subReplyId) => {
          contentPaths.push(`subreplies/${postId}/${replyId}/${subReplyId}`);
        });
      });
    });

    // Only touch items that show a name. Anonymous ones must not change, and writing to an item
    // that no longer exists would create an empty one.
    await Promise.all(
      contentPaths.map(async (path) => {
        const snap = await db.ref(`${path}/authorDisplay`).once("value");
        if (snap.exists() && snap.val() !== ANONYMOUS_NAME) {
          updates[`${path}/authorDisplay`] = ANONYMOUS_NAME;
        }
      }),
    );
  }

  const keysToUpdate = Object.keys(updates);
  if (keysToUpdate.length > 0) {
    console.log(
      `${deleteContent ? "wiping" : "anonymizing"} ${keysToUpdate.length} paths for user ${uid}`,
    );
    await db.ref().update(updates);
    console.log(`successfully ${deleteContent ? "wiped" : "anonymized"} data for user ${uid}`);
  }
};

/**
 * Callable function to permanently delete the current user's account and wipe their data.
 * The client must re-authenticate before calling this to ensure security.
 */
export const deleteAccount = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError("unauthenticated", "User must be logged in to delete their account.");
  }

  const deleteContent = request.data.deleteContent ?? true;
  const db = getDatabase();

  try {
    // 1. Wipe or anonymize user's RTDB data
    await wipeUserData(uid, db, deleteContent);

    // 2. Delete the Firebase Auth User
    await getAuth().deleteUser(uid);

    return { success: true };
  } catch (error) {
    console.error(`Failed to delete account for ${uid}:`, error);
    throw new HttpsError("internal", "An error occurred while deleting the account.");
  }
});
