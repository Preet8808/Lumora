import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createSession } from "@/lib/auth/session";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { randomUUID } from "crypto";
import { isUniqueViolation, rateLimited, serverError } from "@/lib/api/http";
import { consumeRateLimit, getClientIp } from "@/lib/security/rate-limit";

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be at most 80 characters"),
  email: z.string().trim().max(254).email("Invalid email address"),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(72, "Password must be at most 72 characters"),
});

const MAX_REGISTRATIONS_PER_IP = 10;
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const limit = consumeRateLimit(
      `register:${ip}`,
      MAX_REGISTRATIONS_PER_IP,
      REGISTRATION_WINDOW_MS
    );
    if (!limit.allowed) {
      return rateLimited(limit.retryAfterSeconds);
    }

    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { name, email, password } = parsed.data;
    const normalizedEmail = email.toLowerCase();
    const db = await getDb();

    // Check if user already exists
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: "If this email is already registered, please sign in instead." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = randomUUID();

    let newUser;
    try {
      [newUser] = await db
        .insert(users)
        .values({
          id: userId,
          email: normalizedEmail,
          name,
          passwordHash,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();
    } catch (error) {
      // Handle concurrent registration race on the unique email constraint.
      if (isUniqueViolation(error)) {
        return NextResponse.json(
          { error: "If this email is already registered, please sign in instead." },
          { status: 409 }
        );
      }
      throw error;
    }

    await createSession({
      id: newUser.id,
      email: newUser.email,
      name: newUser.name,
      image: newUser.image,
      tokenVersion: newUser.tokenVersion,
    });

    return NextResponse.json({
      success: true,
      user: {
        id: newUser.id,
        email: newUser.email,
        name: newUser.name,
        image: newUser.image,
      },
    });
  } catch (error) {
    return serverError("Registration error", error);
  }
}
