import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { sharePost } from "../functions/index.js";

// functions/index.ts reads these on import, so they have to be set first
const { DB_URL, DB_NAMESPACE } = vi.hoisted(() => {
  const DB_URL = "http://127.0.0.1:9000";
  // a namespace of its own, so test files clearing the default one can't interfere
  const DB_NAMESPACE = "share-post-test";

  process.env.FIREBASE_DATABASE_EMULATOR_HOST = "127.0.0.1:9000";
  process.env.FIREBASE_CONFIG = JSON.stringify({
    projectId: "the-open-dissent-prod",
    databaseURL: `${DB_URL}?ns=${DB_NAMESPACE}`,
  });

  return { DB_URL, DB_NAMESPACE };
});

const SITE = "https://theopendissent.com";

const MARKUP = `"'><b data-probe>&</b>`;
// an id can't contain a slash
const ID_MARKUP = `"'><b data-probe>&\\`;
const ESCAPED_MARKUP =
  "&quot;&#039;&gt;&lt;b data-probe&gt;&amp;&lt;/b&gt;";

/** Writes to the emulator as admin, bypassing the rules. */
const seed = async (path: string, value: unknown) => {
  const url = `${DB_URL}/${path}.json?ns=${DB_NAMESPACE}`;
  const res = await fetch(url, {
    method: "PUT",
    headers: { Authorization: "Bearer owner" },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`seeding failed: ${await res.text()}`);
};

/** Calls the exported handler and returns what it sent or redirected to. */
const requestShare = async (query: Record<string, unknown>) => {
  const result: { html?: string; redirect?: string; csp?: string } = {};
  const res = {
    on: () => res,
    set: (name: string, value: string) => {
      if (name === "Content-Security-Policy") result.csp = value;
      return res;
    },
    send: (html: string) => void (result.html = html),
    redirect: (url: string) => void (result.redirect = url),
  };
  await sharePost({ query, headers: {} } as any, res as any);
  return result;
};

const renderShare = async (query: Record<string, unknown>) => {
  const { html } = await requestShare(query);
  if (html === undefined) throw new Error("expected a page, got a redirect");
  return html;
};

/** Reads the content of a meta tag, still escaped. */
const meta = (html: string, name: string) =>
  html.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];

const unescapeHtml = (text = "") =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#039;", "'")
    .replaceAll("&amp;", "&");

/** Reads the share URL's params back, the way a browser would. */
const shareParams = (html: string) => {
  const url = new URL(unescapeHtml(meta(html, "og:url")));
  expect(url.origin + url.pathname).toBe(`${SITE}/share`);
  return Object.fromEntries(url.searchParams);
};

/** Runs the page's only script against its link and returns where it navigates. */
const scriptTarget = (html: string) => {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  expect(scripts).toHaveLength(1);
  const link = html.match(/<a id="([^"]*)" href="([^"]*)"/);
  const window = { location: { href: "" } };
  const document = {
    getElementById: (id: string) =>
      id === link?.[1] ? { href: unescapeHtml(link[2]) } : null,
  };
  new Function("window", "document", scripts[0][1])(window, document);
  return window.location.href;
};

describe("sharePost", () => {
  beforeAll(async () => {
    const content = { postContent: "Hello world", authorDisplay: "bruin" };
    await seed("", {
      posts: { post1: content },
      replies: { post1: { reply1: content } },
      subreplies: { post1: { reply1: { sub1: content } } },
    });
  });

  it.each([
    [
      "post",
      { s: "post1" },
      "/share?s=post1",
      "/post/post1",
    ],
    [
      "reply",
      { s: "reply1", p: "post1" },
      "/share?s=reply1&amp;p=post1",
      "/post/post1?reply=reply1",
    ],
    [
      "sub-reply",
      { s: "sub1", p: "reply1", r: "post1" },
      "/share?s=sub1&amp;p=reply1&amp;r=post1",
      "/post/post1?reply=reply1&subreply=sub1",
    ],
  ])("renders a %s and forwards to it", async (_type, query, share, app) => {
    const html = await renderShare(query);

    expect(html).toContain("<title>@bruin on TheOpenDissent.com</title>");
    expect(meta(html, "og:title")).toBe("@bruin on TheOpenDissent.com");
    expect(meta(html, "og:description")).toBe("“Hello world”");
    expect(meta(html, "og:url")).toBe(`${SITE}${share}`);
    expect(meta(html, "og:image")).toBe(`${SITE}/og-image.jpg`);
    expect(meta(html, "twitter:image")).toBe(`${SITE}/og-image.jpg`);
    expect(scriptTarget(html)).toBe(`${SITE}${app}`);
  });

  it("redirects home when the content does not exist", async () => {
    expect(await requestShare({})).toEqual({ redirect: SITE });
    expect(await requestShare({ s: "missing" })).toEqual({ redirect: SITE });
  });

  it.each([
    { s: "/" },
    { s: "post1/" },
    { s: "/", p: "post1" },
    { s: "reply1", p: "/" },
    { s: "post1", r: "/" },
  ])("redirects home when an id contains a slash: %o", async (query) => {
    expect(await requestShare(query)).toEqual({ redirect: SITE });
  });

  it("escapes stored text", async () => {
    await seed("posts/markup", {
      postContent: MARKUP,
      authorDisplay: MARKUP,
    });
    const html = await renderShare({ s: "markup" });

    expect(html).not.toContain("<b data-probe");
    expect(html).toContain(`<title>@${ESCAPED_MARKUP} on`);
    for (const tag of ["og:title", "twitter:title"]) {
      expect(meta(html, tag)).toBe(`@${ESCAPED_MARKUP} on TheOpenDissent.com`);
    }
    for (const tag of ["og:description", "twitter:description"]) {
      expect(meta(html, tag)).toBe(`“${ESCAPED_MARKUP}”`);
    }
  });

  it("cuts long content before escaping it", async () => {
    await seed("posts/long", { postContent: "&".repeat(301) });
    const html = await renderShare({ s: "long" });

    expect(meta(html, "og:description")).toBe(`“${"&amp;".repeat(300)}...”`);
  });

  it("does not cut an emoji in half", async () => {
    const start = "a".repeat(299) + "😀";
    await seed("posts/emoji", { postContent: `${start}more` });
    const html = await renderShare({ s: "emoji" });

    expect(meta(html, "og:description")).toBe(`“${start}...”`);
  });

  it("handles stored values that are not strings", async () => {
    await seed("posts/odd", { postContent: 42, authorDisplay: { a: MARKUP } });
    const html = await renderShare({ s: "odd" });

    expect(html).not.toContain("<b data-probe");
    expect(meta(html, "og:description")).toBe("“42”");
  });

  it("encodes ids in every position", async () => {
    const id = ID_MARKUP;
    const encoded = encodeURIComponent(id);
    const content = { postContent: "Hello" };
    await seed(`posts/${encoded}`, content);
    await seed(`replies/${encoded}/${encoded}`, content);
    await seed(`subreplies/${encoded}/${encoded}/${encoded}`, content);

    const pages = [
      [{ s: id }, {}],
      [{ s: id, p: id }, { reply: id }],
      [{ s: id, p: id, r: id }, { reply: id, subreply: id }],
    ] as const;
    for (const [query, appParams] of pages) {
      const html = await renderShare(query);
      expect(html).not.toContain("<b data-probe");
      expect(shareParams(html)).toEqual(query);

      const app = new URL(scriptTarget(html));
      expect(app.origin).toBe(SITE);
      expect(decodeURIComponent(app.pathname)).toBe(`/post/${id}`);
      expect(Object.fromEntries(app.searchParams)).toEqual(appParams);
    }
  });

  it("encodes a root id that was not part of the lookup", async () => {
    const html = await renderShare({ s: "post1", r: ID_MARKUP });

    expect(html).not.toContain("<b data-probe");
    expect(scriptTarget(html)).toBe(`${SITE}/post/post1`);
  });

  it("uses the first value of a repeated param and ignores nested ones", async () => {
    const html = await renderShare({
      s: ["post1", MARKUP],
      p: { nested: MARKUP },
      r: [{ nested: MARKUP }],
    });

    expect(html).not.toContain("<b data-probe");
    expect(meta(html, "og:url")).toBe(`${SITE}/share?s=post1`);
  });

  it("sends a policy that allows only its own script", async () => {
    const { html, csp } = await requestShare({ s: "post1" });
    const script = html?.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
    const hash = createHash("sha256").update(script).digest("base64");

    expect(csp?.split("; ")).toEqual(
      expect.arrayContaining([
        "default-src 'none'",
        `script-src 'sha256-${hash}'`,
        `img-src 'self' ${SITE}`,
      ]),
    );
  });
});
