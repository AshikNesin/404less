import type { Context } from "hono";

/**
 * The request's JSON object with its fields still unchecked, or `{}` when the
 * body is missing, malformed or not an object. Callers validate each field.
 */
export async function jsonBody(c: Context): Promise<Record<string, unknown>> {
  const body = await c.req.json().catch(() => null);
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
}
