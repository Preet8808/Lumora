import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { users, type User } from "@/lib/db/schema";
import { getAuthSecret } from "@/lib/env";

const COOKIE_NAME = "lumora_session";

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
}

export interface SessionUserInput extends SessionUser {
  tokenVersion?: number;
}

export async function createSession(user: SessionUserInput): Promise<string> {
  const token = await new SignJWT({
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
    tv: user.tokenVersion ?? 0,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getAuthSecret());

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  });

  return token;
}

export async function getSession(): Promise<SessionUser | null> {
  // Read cookies before touching the signing secret so pages that call this
  // during a prerender pass are marked dynamic instead of failing the build.
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  // Missing/invalid secret is a configuration error and must fail loudly.
  const secret = getAuthSecret();

  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, secret);
    payload = verified.payload as Record<string, unknown>;
  } catch {
    return null;
  }

  const userId = typeof payload.id === "string" ? payload.id : null;
  if (!userId) return null;

  // Verify the account still exists and the token has not been revoked.
  // This invalidates sessions for deleted users immediately.
  try {
    const db = await getDb();
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        image: users.image,
        tokenVersion: users.tokenVersion,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) return null;
    if (Number(payload.tv ?? 0) !== Number(user.tokenVersion ?? 0)) return null;

    return {
      id: user.id,
      email: user.email,
      name: user.name || null,
      image: user.image || null,
    };
  } catch (error) {
    console.error("Session verification failed:", error);
    return null;
  }
}

export async function getCurrentUser(): Promise<User | null> {
  const session = await getSession();
  if (!session) return null;

  const db = await getDb();
  const [user] = await db.select().from(users).where(eq(users.id, session.id)).limit(1);
  return user || null;
}

export async function requireAuth(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

/**
 * Revokes every session token issued for the user (logout-all, password
 * change, or account compromise response). Existing tokens fail the
 * token-version check in getSession().
 */
export async function bumpTokenVersion(userId: string): Promise<void> {
  const db = await getDb();
  await db
    .update(users)
    .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, userId));
}
