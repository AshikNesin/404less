import type { D1Database } from "@cloudflare/workers-types";
import type { Env as WorkerEnv } from "../../apps/web/src/server/types";

/** The bindings vitest.config.worker.ts gives the suite: the Worker's own plus scratch databases. */
interface TestEnv extends WorkerEnv {
  LEGACY_DB: D1Database;
  FRESH_DB: D1Database;
  SKIPPED_DB: D1Database;
  FRESH2_DB: D1Database;
}

declare global {
  namespace Cloudflare {
    interface Env extends TestEnv {}
  }
}
