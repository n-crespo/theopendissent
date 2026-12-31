import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const SHARE_POST_URL =
  "http://127.0.0.1:5001/the-open-dissent-prod/us-central1/sharePost";
// where the emulated sharePost thinks the site is
const EMULATED_SITE = "http://127.0.0.1:5173";

/** Stands in for the /share rewrite in vercel.json, which the dev server ignores. */
const devShareLinks = (): Plugin => ({
  name: "dev-share-links",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const match = req.url?.match(/^\/share(\?.*)?$/);
      if (!match) return next();

      // relative links keep the developer on the origin where they're signed in
      const toRelative = (text: string) => text.replaceAll(EMULATED_SITE, "");

      try {
        const share = await fetch(SHARE_POST_URL + (match[1] ?? ""), {
          redirect: "manual",
        });
        const body = toRelative(await share.text());

        res.statusCode = share.status;
        for (const name of ["Content-Type", "Content-Security-Policy"]) {
          const value = share.headers.get(name);
          if (value) res.setHeader(name, toRelative(value));
        }
        const location = share.headers.get("Location");
        if (location) res.setHeader("Location", toRelative(location) || "/");
        // sharePost allows an hour of caching, which would hide local changes
        res.setHeader("Cache-Control", "no-store");
        res.end(body);
      } catch {
        res.statusCode = 502;
        res.setHeader("Content-Type", "text/plain");
        res.end(
          "Share links need the functions emulator. Start it with `pnpm emulate`.",
        );
      }
    });
  },
});

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd()), ...process.env };
  // preview auth fakes login, so refuse to ship it to production
  if (env.VITE_PREVIEW_AUTH === "true" && env.VERCEL_ENV === "production") {
    throw new Error("VITE_PREVIEW_AUTH must not be enabled in production");
  }

  return {
    plugins: [react(), devShareLinks()],
    // ensures assets are served from the root
    base: "/",
    // adds support for importing svgs as strings
    assetsInclude: ["**/*.svg"],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Put all Firebase code in its own file
            if (id.includes("node_modules/firebase")) {
              return "firebase";
            }
            // Put React and Router in their own file
            if (
              id.includes("node_modules/react") ||
              id.includes("node_modules/react-dom") ||
              id.includes("node_modules/react-router")
            ) {
              return "react-vendor";
            }
            // Put Framer Motion in its own file
            if (id.includes("node_modules/framer-motion")) {
              return "framer";
            }
          },
        },
      },
    },
  };
});
