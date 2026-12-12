import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { usageDaily } from "@/lib/db/schema";

export const DAILY_RUN_LIMIT = Number(process.env.DAILY_RUN_LIMIT ?? 30);

export class DailyLimitError extends Error {
  constructor() {
    super(
      `Daily agent-run limit reached (${DAILY_RUN_LIMIT} runs). Try again tomorrow or use an already approved plan.`,
    );
    this.name = "DailyLimitError";
  }
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export type UsageToday = { used: number; limit: number; remaining: number };

export async function getUsageToday(userId: string): Promise<UsageToday> {
  const rows = await getDb()
    .select({ runs: usageDaily.runs })
    .from(usageDaily)
    .where(and(eq(usageDaily.userId, userId), eq(usageDaily.day, todayIso())))
    .limit(1);
  const used = rows[0]?.runs ?? 0;
  return { used, limit: DAILY_RUN_LIMIT, remaining: Math.max(0, DAILY_RUN_LIMIT - used) };
}

export async function consumeRun(userId: string): Promise<UsageToday> {
  const db = getDb();
  const day = todayIso();
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ runs: usageDaily.runs })
      .from(usageDaily)
      .where(and(eq(usageDaily.userId, userId), eq(usageDaily.day, day)))
      .for("update");
    if (!rows.length) {
      await tx.insert(usageDaily).values({ userId, day, runs: 1 });
      return { used: 1, limit: DAILY_RUN_LIMIT, remaining: DAILY_RUN_LIMIT - 1 };
    }
    const used = rows[0].runs;
    if (used >= DAILY_RUN_LIMIT) {
      throw new DailyLimitError();
    }
    await tx
      .update(usageDaily)
      .set({ runs: used + 1 })
      .where(and(eq(usageDaily.userId, userId), eq(usageDaily.day, day)));
    const next = used + 1;
    return { used: next, limit: DAILY_RUN_LIMIT, remaining: Math.max(0, DAILY_RUN_LIMIT - next) };
  });
}
