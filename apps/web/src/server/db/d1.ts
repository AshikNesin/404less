import { drizzle } from "drizzle-orm/d1";
import type { Env } from "../types";

/**
 * Drizzle on the D1 binding, for the code that runs where no app has booted
 * and `db` is therefore unset: `worker/boot.ts` and the Durable Objects.
 */
export function openD1(binding: Env["DB"]) {
  return drizzle(binding as never);
}
