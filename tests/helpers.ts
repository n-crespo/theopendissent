import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  RulesTestContext,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";

const HOST = "127.0.0.1";
const PORT = 9000;

/**
 * Connects a test file to its own emulator database.
 *
 * `clearDatabase` clears the namespace named after `projectId`, so the database
 * must use that same name. Pass a name no other test file uses, because files
 * run in parallel and each one clears its database. The `demo-` prefix marks a
 * project that Firebase never resolves to a real one.
 */
export const createTestEnv = (projectId: `demo-${string}`) =>
  initializeTestEnvironment({
    projectId,
    database: {
      host: HOST,
      port: PORT,
      rules: readFileSync(resolve(process.cwd(), "database.rules.json"), "utf8"),
    },
  });

/** The database of the test environment the context came from. */
export const dbFromContext = (context: RulesTestContext) => context.database();

/**
 * Points the Admin SDK's default app at the same emulator database. Call before
 * importing anything from `functions/`, which initializes the app on import.
 */
export const useAdminEmulator = (projectId: `demo-${string}`) => {
  process.env.GCLOUD_PROJECT = projectId;
  process.env.FIREBASE_CONFIG = JSON.stringify({
    projectId,
    databaseURL: `http://${HOST}:${PORT}?ns=${projectId}`,
  });
  process.env.FIREBASE_DATABASE_EMULATOR_HOST = `${HOST}:${PORT}`;
  process.env.FIREBASE_AUTH_EMULATOR_HOST = `${HOST}:9099`;
};
