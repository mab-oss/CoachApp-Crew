"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { profiles, users } from "@/lib/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";
import { loginSchema, registerSchema } from "@/lib/validation";

export type AuthState = { error?: string };

export async function loginAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: "Enter a valid email and a password of at least 8 characters." };
  }
  try {
    const rows = await getDb()
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);
    const user = rows[0];
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return { error: "Email or password is incorrect." };
    }
    await createSession(user.id);
  } catch {
    return { error: "Could not sign in. Try again in a moment." };
  }
  redirect("/dashboard");
}

export async function registerAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = registerSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    name: formData.get("name") || undefined,
  });
  if (!parsed.success) {
    return { error: "Enter a name, a valid email, and a password of at least 8 characters." };
  }
  try {
    const db = getDb();
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, parsed.data.email))
      .limit(1);
    if (existing.length) {
      return { error: "An account with that email already exists." };
    }
    const inserted = await db
      .insert(users)
      .values({
        email: parsed.data.email,
        name: parsed.data.name ?? null,
        passwordHash: hashPassword(parsed.data.password),
      })
      .returning({ id: users.id });
    const user = inserted[0];
    if (!user) return { error: "Could not create the account." };
    await db.insert(profiles).values({ userId: user.id }).onConflictDoNothing();
    await createSession(user.id);
  } catch {
    return { error: "Could not create the account. Try again in a moment." };
  }
  redirect("/dashboard");
}

export async function logoutAction(): Promise<void> {
  await destroySession();
  redirect("/login");
}
