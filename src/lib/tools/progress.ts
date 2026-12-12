import type { ExerciseTrend, TrendReport, Workout } from "@/lib/types";

const PAIN_PATTERN = /pain|hurt|injur|knee|back|shoulder|elbow|wrist|ankle|hip|ache|sore/i;

export function estimatedOneRepMax(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

function daysBetween(a: string, b: string): number {
  const first = new Date(`${a}T00:00:00Z`).getTime();
  const second = new Date(`${b}T00:00:00Z`).getTime();
  return Math.round((second - first) / 86_400_000);
}

function weeksBetween(a: string, b: string): number {
  return Math.max(0, Math.round(daysBetween(a, b) / 7));
}

export function computeTrends(workouts: Workout[]): TrendReport {
  const sorted = [...workouts]
    .filter((workout) => workout.exercise && workout.performedOn)
    .sort((a, b) => a.performedOn.localeCompare(b.performedOn));

  const byExercise = new Map<string, Workout[]>();
  for (const workout of sorted) {
    const key = workout.exercise.trim();
    const list = byExercise.get(key) ?? [];
    list.push(workout);
    byExercise.set(key, list);
  }

  const exercises: ExerciseTrend[] = [];
  for (const [exercise, entries] of byExercise) {
    const withE1rm = entries.map((entry) => ({
      ...entry,
      e1rm: estimatedOneRepMax(entry.weightKg, entry.reps),
    }));
    const best = withE1rm.reduce((top, entry) => (entry.e1rm > top.e1rm ? entry : top), withE1rm[0]);
    const latest = withE1rm[withE1rm.length - 1];
    const lastDate = latest.performedOn;
    const firstDate = withE1rm[0].performedOn;
    const windowStart = new Date(new Date(`${lastDate}T00:00:00Z`).getTime() - 28 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const recent = withE1rm.filter((entry) => entry.performedOn >= windowStart);
    const recentE1rm = recent.reduce((top, entry) => Math.max(top, entry.e1rm), 0);
    const changeOver4Weeks =
      recent.length >= 2 ? Math.round((recent[recent.length - 1].e1rm - recent[0].e1rm) * 10) / 10 : 0;
    const weeksSincePr = weeksBetween(best.performedOn, lastDate);
    const painEntry = [...withE1rm].reverse().find((entry) => entry.notes && PAIN_PATTERN.test(entry.notes));
    exercises.push({
      exercise,
      sessions: withE1rm.length,
      firstDate,
      lastDate,
      bestE1rm: best.e1rm,
      recentE1rm,
      lastWeightKg: latest.weightKg,
      lastReps: latest.reps,
      changeOver4Weeks,
      weeksSincePr,
      stalled: weeksSincePr >= 4 || (withE1rm.length >= 3 && changeOver4Weeks <= 0),
      improving: changeOver4Weeks > 0 && weeksSincePr < 4,
      hasPainNote: Boolean(painEntry),
      painNote: painEntry?.notes ?? undefined,
    });
  }

  exercises.sort((a, b) => a.exercise.localeCompare(b.exercise));
  const weeksCovered = sorted.length ? weeksBetween(sorted[0].performedOn, sorted[sorted.length - 1].performedOn) + 1 : 0;

  const improving = exercises.filter((exercise) => exercise.improving).sort((a, b) => b.changeOver4Weeks - a.changeOver4Weeks)[0];
  const stalled = exercises.filter((exercise) => exercise.stalled).sort((a, b) => b.weeksSincePr - a.weeksSincePr)[0];

  let headline = "Not enough history yet. Log a few workouts and ask again.";
  if (improving && stalled) {
    headline = `${improving.exercise} is up ${improving.changeOver4Weeks.toFixed(1)} kg over 4 weeks, while ${stalled.exercise} has not improved for ${stalled.weeksSincePr} weeks.`;
  } else if (improving) {
    headline = `${improving.exercise} is up ${improving.changeOver4Weeks.toFixed(1)} kg over the last 4 weeks.`;
  } else if (stalled) {
    headline = `${stalled.exercise} has not improved for ${stalled.weeksSincePr} weeks.`;
  } else if (exercises.length) {
    headline = `Training is steady across ${exercises.length} tracked lift${exercises.length === 1 ? "" : "s"}.`;
  }

  return {
    generatedAt: new Date().toISOString(),
    totalWorkouts: sorted.length,
    weeksCovered,
    exercises,
    headline,
  };
}
