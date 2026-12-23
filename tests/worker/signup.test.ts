// SIGNUP_ENABLED="0" closes sign-up on an instance: anyone with an account
// still gets a sign-in link, a new email is refused and no user row is made.
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { expect, test } from "vitest";
import { signupEnabled } from "../../apps/web/src/server/api/auth/auth.routes";
import worker from "../../apps/web/src/server/entry.worker";

async function requestLink(email: string, bindings: Cloudflare.Env) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request("http://localhost/api/v1/auth/magic", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }) as never,
    bindings as never,
    ctx as never,
  );
  await waitOnExecutionContext(ctx);
  return res;
}

async function userCount(email: string): Promise<number> {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE email = ?")
    .bind(email)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

test("SIGNUP_ENABLED is open unless turned off", () => {
  expect(signupEnabled({})).toBe(true);
  expect(signupEnabled({ SIGNUP_ENABLED: "1" })).toBe(true);
  expect(signupEnabled({ SIGNUP_ENABLED: "0" })).toBe(false);
  expect(signupEnabled({ SIGNUP_ENABLED: " Off " })).toBe(false);
  expect(signupEnabled({ SIGNUP_ENABLED: "false" })).toBe(false);
});

test("closed sign-up refuses new emails but lets existing accounts sign in", async () => {
  const closed = { ...env, SIGNUP_ENABLED: "0" };

  const owner = "owner-closed@example.com";
  const open = await requestLink(owner, env);
  expect(open.status).toBe(200);

  const again = await requestLink(owner, closed);
  expect(again.status).toBe(200);
  expect(((await again.json()) as { devLink?: string }).devLink).toContain("/auth/verify");

  const stranger = "stranger-closed@example.com";
  const refused = await requestLink(stranger, closed);
  expect(refused.status).toBe(403);
  expect(((await refused.json()) as { error: string }).error).toMatch(/sign-up is closed/i);
  expect(await userCount(stranger)).toBe(0);
});
