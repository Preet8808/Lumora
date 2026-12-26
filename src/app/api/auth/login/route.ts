import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createSession } from "@/lib/auth/session";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { rateLimited, serverError } from "@/lib/api/http";
import {
  clearKey,
  consumeRateLimit,
  getClientIp,
  getFailureState,
  recordFailure,
} from "@/lib/security/rate-limit";

const loginSchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(1).max(72),
});

// Spend comparable time for unknown accounts to avoid user enumeration by timing.
const DUMMY_PASSWORD_HASH =
  "$2b$10$qLjMGfPkfl88WckTuSVk5OLK/qkj4qVJ8swHHE/BPbxdGD/CqfH9W";

const MAX_FAILED_ATTEMPTS = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_IP = 30;
const IP_WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);

    const ipLimit = consumeRateLimit(`login-attempt:${ip}`, MAX_ATTEMPTS_PER_IP, IP_WINDOW_MS);
    if (!ipLimit.allowed) {
      return rateLimited(ipLimit.retryAfterSeconds);
    }

    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid email or password format" }, { status: 400 });
    }

    const email = parsed.data.email.toLowerCase();
    const { password } = parsed.data;

    // Lockout is tracked per account (not per IP) so rotating proxy headers
    // cannot bypass it. The per-IP attempt limit above covers spraying.
    const failureKey = `login-fail:${email}`;
    const failures = getFailureState(failureKey);
    if (failures.count >= MAX_FAILED_ATTEMPTS) {
      return rateLimited(
        failures.retryAfterSeconds,
        "Too many failed sign-in attempts. Please try again later."
      );
    }

    const db = await getDb();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    if (!user || !user.passwordHash) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH);
      recordFailure(failureKey, FAILURE_WINDOW_MS);
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    if (!passwordValid) {
      recordFailure(failureKey, FAILURE_WINDOW_MS);
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    clearKey(failureKey);

    await createSession({
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
      tokenVersion: user.tokenVersion,
    });

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
      },
    });
  } catch (error) {
    return serverError("Login error", error);
  }
}
