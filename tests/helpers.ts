import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  RulesTestContext,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";

const HOST = "127.0.0.1";
const PORT = 9000;

// Use a different projectId in each test file: files run in parallel and each clears its database.
export const createTestEnv = (projectId: `demo-${string}`) =>
  initializeTestEnvironment({
    projectId,
    database: {
      host: HOST,
      port: PORT,
      rules: readFileSync(resolve(process.cwd(), "database.rules.json"), "utf8"),
    },
  });

export const dbFromContext = (context: RulesTestContext) => context.database();

// Call before importing functions/, which initializes the Admin SDK on import.
export const useAdminEmulator = (projectId: `demo-${string}`) => {
  process.env.GCLOUD_PROJECT = projectId;
  process.env.FIREBASE_CONFIG = JSON.stringify({
    projectId,
    databaseURL: `http://${HOST}:${PORT}?ns=${projectId}`,
  });
  process.env.FIREBASE_DATABASE_EMULATOR_HOST = `${HOST}:${PORT}`;
  process.env.FIREBASE_AUTH_EMULATOR_HOST = `${HOST}:9099`;
};
