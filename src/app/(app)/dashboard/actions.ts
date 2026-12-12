"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { workouts } from "@/lib/db/schema";
import type { Workout } from "@/lib/types";
import { workoutSchema } from "@/lib/validation";

export type WorkoutState = { error?: string; success?: boolean };

export async function addWorkoutAction(_prev: WorkoutState, formData: FormData): Promise<WorkoutState> {
  const user = await requireUser();
  const parsed = workoutSchema.safeParse({
    performedOn: formData.get("performedOn"),
    exercise: formData.get("exercise"),
    weightKg: formData.get("weightKg"),
    reps: formData.get("reps"),
    sets: formData.get("sets"),
    notes: formData.get("notes") || undefined,
  });
  if (!parsed.success) {
    return { error: "Check the workout fields: date, exercise, load, reps and sets are required." };
  }
  try {
    await getDb().insert(workouts).values({
      userId: user.id,
      performedOn: parsed.data.performedOn,
      exercise: parsed.data.exercise,
      weightKg: parsed.data.weightKg,
      reps: parsed.data.reps,
      sets: parsed.data.sets,
      notes: parsed.data.notes ?? null,
    });
    revalidatePath("/dashboard");
    revalidatePath("/coach");
    return { success: true };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the workout." };
  }
}

export async function deleteWorkoutAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await getDb().delete(workouts).where(and(eq(workouts.id, id), eq(workouts.userId, user.id)));
  revalidatePath("/dashboard");
  revalidatePath("/coach");
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buildDemoWorkouts(): Omit<Workout, "id">[] {
  const rows: Omit<Workout, "id">[] = [];
  const start = new Date();
  start.setUTCHours(12, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 55);
  for (let week = 0; week < 8; week += 1) {
    const monday = new Date(start);
    monday.setUTCDate(start.getUTCDate() + week * 7);
    const wednesday = new Date(monday);
    wednesday.setUTCDate(monday.getUTCDate() + 2);
    const friday = new Date(monday);
    friday.setUTCDate(monday.getUTCDate() + 4);

    rows.push({
      performedOn: isoDate(monday),
      exercise: "Back squat",
      weightKg: Math.round((80 + week * 2.5) * 2) / 2,
      reps: 5,
      sets: 3,
      notes: null,
    });
    rows.push({
      performedOn: isoDate(wednesday),
      exercise: "Bench press",
      weightKg: Math.round((60 + week * 1.5) * 2) / 2,
      reps: 5,
      sets: 3,
      notes: null,
    });
    rows.push({
      performedOn: isoDate(friday),
      exercise: "Overhead press",
      weightKg: 40,
      reps: 8,
      sets: 3,
      notes: week === 7 ? "Shoulder pain during the last set." : null,
    });
    if (week >= 5) {
      rows.push({
        performedOn: isoDate(friday),
        exercise: "Deadlift",
        weightKg: 100 + (week - 5) * 5,
        reps: 5,
        sets: 1,
        notes: null,
      });
    }
  }
  return rows;
}

export async function loadDemoDataAction(): Promise<void> {
  const user = await requireUser();
  const db = getDb();
  const rows = buildDemoWorkouts();
  await db.delete(workouts).where(eq(workouts.userId, user.id));
  await db.insert(workouts).values(rows.map((row) => ({ ...row, userId: user.id })));
  revalidatePath("/dashboard");
  revalidatePath("/coach");
}

export async function clearWorkoutsAction(): Promise<void> {
  const user = await requireUser();
  await getDb().delete(workouts).where(eq(workouts.userId, user.id));
  revalidatePath("/dashboard");
  revalidatePath("/coach");
}
