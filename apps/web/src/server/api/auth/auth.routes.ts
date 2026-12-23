// Auth: magic-link request + verification, session cookie, logout.
import { Hono } from "hono";
import { getMailer } from "../../lib/mailer";
import { getCookie } from "hono/cookie";
import { newId, now, SESSION_COOKIE, signSession, verifySession } from "../../lib/auth";
import { jsonBody } from "../../lib/body";
import type { Env } from "../../types";
import { eq, lt } from "drizzle-orm";
import { authRateLimiter } from "@groot/core/middlewares/rate-limit.middleware";
import { HttpError } from "@groot/core/errors";
import type { MiddlewareHandler } from "hono";
import { batch, db, magicTokens, teamMembers, teams, users } from "../../db";
import {
  DEMO_SITE_ID,
  DEMO_USER_ID,
  demoEnabled,
  ensureDemoData,
  isDemoUser,
} from "../demo/demo.service";

export const auth = new Hono<{ Bindings: Env }>();

/** Sign-up is open unless SIGNUP_ENABLED is "0", "false", "no" or "off". */
export function signupEnabled(env: Pick<Env, "SIGNUP_ENABLED">): boolean {
  return !["0", "false", "no", "off"].includes((env.SIGNUP_ENABLED ?? "").trim().toLowerCase());
}

/** Hosts where the sign-in link may be shown instead of emailed: local development only. */
function isLoopback(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return h === "localhost" || h.endsWith(".localhost") || h === "::1" || h.startsWith("127.");
}

/**
 * Core's per-IP auth limiter (20 requests / 15 min by default), answering in
 * this router's bare `{ error }` shape instead of groot's envelope.
 */
const magicRateLimit: MiddlewareHandler = async (c, next) => {
  try {
    await authRateLimiter(c as never, next);
  } catch (error) {
    if (error instanceof HttpError && error.statusCode === 429) {
      return c.json({ error: "too many sign-in requests, try again later" }, 429);
    }
    throw error;
  }
};

auth.post("/magic", magicRateLimit, async (c) => {
  const { email } = await jsonBody(c);
  if (
    !email ||
    typeof email !== "string" ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
    email.length > 254
  ) {
    return c.json({ error: "invalid email" }, 400);
  }
  const normalized = email.toLowerCase();

  const mailer = getMailer(c.env);
  // Without email, the link can only be handed back in the response: allowed on
  // a local dev server, never on a public host (anyone could sign in as anyone).
  const showLink = !mailer && isLoopback(new URL(c.req.url).hostname);
  if (!mailer && !showLink) {
    return c.json({ error: "email is not configured: set RESEND_API_KEY" }, 503);
  }

  // Closed sign-up: only emails that already have an account get a link.
  if (!signupEnabled(c.env)) {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalized))
      .get();
    if (!existing) {
      return c.json(
        { error: "Sign-up is closed on this instance. Deploy your own 404less to use it." },
        403,
      );
    }
  }

  // Upsert user
  await db
    .insert(users)
    .values({ id: newId(), email: normalized, created_at: now() })
    .onConflictDoNothing({ target: users.email });
  const user = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalized))
    .get();

  // Create magic token (15 min TTL)
  const token = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, "");
  await db
    .insert(magicTokens)
    .values({ token, user_id: user!.id, expires_at: now() + 15 * 60 * 1000 });

  const link = `${new URL(c.req.url).origin}/api/v1/auth/verify?token=${token}`;

  if (mailer) {
    await mailer.send({
      to: normalized,
      subject: "Your 404less sign-in link",
      html: `<div style="font-family:system-ui,sans-serif;color:#1b1e27;max-width:480px">
        <p style="font-size:15px">Click the button to sign in to 404less. The link expires in 15 minutes.</p>
        <p><a href="${link}" style="display:inline-block;background:#1f1f23;color:#fff;text-decoration:none;padding:10px 16px;border-radius:8px;font-weight:600">Sign in to 404less</a></p>
        <p style="font-size:12px;color:#6b7280">Or paste this link into your browser:<br>${link}</p>
        <p style="font-size:12px;color:#6b7280">If you didn’t request this, you can ignore this email.</p></div>`,
      text: `Sign in to 404less: ${link}\nThe link expires in 15 minutes.`,
    });
    return c.json({ ok: true, emailed: true });
  }
  // Local dev (no RESEND_API_KEY, loopback host): return the link so you can sign in.
  console.log("[404less] magic link for", normalized, ":", link);
  return c.json({ ok: true, emailed: false, devLink: link });
});

/**
 * The live demo: sign in as the shared read-only demo account (no email), with
 * its data written or refreshed first. Off unless DEMO_ENABLED is set.
 */
auth.get("/demo", async (c) => {
  if (!demoEnabled(c.env)) return c.redirect("/app/login?error=demo-off");
  await ensureDemoData();
  const cookie = await signSession(DEMO_USER_ID);
  // a short session: the demo is a look around, not an account to come back to
  c.header(
    "Set-Cookie",
    `${SESSION_COOKIE}=${cookie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24}`,
  );
  return c.redirect(`/app/sites/${DEMO_SITE_ID}`);
});

auth.get("/verify", async (c) => {
  const token = c.req.query("token");
  if (!token) return c.json({ error: "missing token" }, 400);
  // Consume the token atomically: of two concurrent requests only one gets the row back.
  const [row] = await db
    .delete(magicTokens)
    .where(eq(magicTokens.token, token))
    .returning({ user_id: magicTokens.user_id, expires_at: magicTokens.expires_at });
  await db.delete(magicTokens).where(lt(magicTokens.expires_at, now()));
  if (!row || row.expires_at < now()) return c.redirect("/app/login?error=expired");
  await ensureTeam(c.env, row.user_id);

  const cookie = await signSession(row.user_id);
  c.header(
    "Set-Cookie",
    `${SESSION_COOKIE}=${cookie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`,
  );
  return c.redirect("/app");
});

/**
 * The signed-in user in groot's response envelope: what @groot/shell's session
 * store (`checkAuth`, ProtectedRoute) reads. 401 without a valid session.
 */
auth.get("/me", async (c) => {
  const userId = await verifySession(getCookie(c, SESSION_COOKIE));
  const user = userId
    ? await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.id, userId))
        .get()
    : undefined;
  if (!user)
    return c.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Not signed in" } },
      401,
    );
  return c.json({
    success: true,
    data: { id: user.id, email: user.email, name: null, demo: isDemoUser(user.id) },
  });
});

auth.post("/logout", async (c) => {
  c.header("Set-Cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  return c.json({ ok: true });
});

/** Every user gets a personal team on first sign-in, so "add a site" never needs a team step. */
async function ensureTeam(env: Env, userId: string): Promise<void> {
  const member = await db
    .select({ ok: teamMembers.user_id })
    .from(teamMembers)
    .where(eq(teamMembers.user_id, userId))
    .limit(1)
    .get();
  if (member) return;
  const teamId = newId();
  await batch([
    db
      .insert(teams)
      .values({ id: teamId, name: "Personal", owner_user_id: userId, created_at: now() }),
    db.insert(teamMembers).values({ team_id: teamId, user_id: userId, role: "owner" }),
  ]);
}
