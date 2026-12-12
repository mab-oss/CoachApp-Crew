"use server";

import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { runs, workouts } from "@/lib/db/schema";
import { runTrainingCrew } from "@/lib/agents/training-crew";
import { consumeRun, DailyLimitError } from "@/lib/limits";

export type CoachState = { error?: string; runId?: string };

export async function askCoachAction(_prev: CoachState, formData: FormData): Promise<CoachState> {
  const user = await requireUser();
  const question = String(formData.get("question") ?? "").slice(0, 500);
  try {
    await consumeRun(user.id);
    const rows = await getDb()
      .select()
      .from(workouts)
      .where(eq(workouts.userId, user.id))
      .orderBy(desc(workouts.performedOn))
      .limit(500);
    const result = runTrainingCrew({
      workouts: rows.map((row) => ({
        id: row.id,
        performedOn: row.performedOn,
        exercise: row.exercise,
        weightKg: row.weightKg,
        reps: row.reps,
        sets: row.sets,
        notes: row.notes,
      })),
      notes: question,
    });
    const inserted = await getDb()
      .insert(runs)
      .values({
        userId: user.id,
        kind: "training",
        status: result.status,
        provider: result.provider,
        model: result.model,
        rounds: result.rounds,
        costUsd: result.costUsd,
        durationMs: result.durationMs,
        trace: result.trace,
        result,
      })
      .returning({ id: runs.id });
    revalidatePath("/coach");
    revalidatePath("/crew");
    return { runId: inserted[0]?.id };
  } catch (error) {
    if (error instanceof DailyLimitError) return { error: error.message };
    return { error: error instanceof Error ? error.message : "The coach could not respond." };
  }
}

export async function decideTrainingRunAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  if (!id || (decision !== "accepted" && decision !== "rejected")) return;
  await getDb()
    .update(runs)
    .set({ status: decision })
    .where(and(eq(runs.id, id), eq(runs.userId, user.id), eq(runs.kind, "training")));
  revalidatePath("/coach");
  revalidatePath("/crew");
}
