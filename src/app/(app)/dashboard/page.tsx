import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { CalendarDays, Dumbbell, Sparkles, Target, Trash2, TrendingUp } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { profiles, workouts } from "@/lib/db/schema";
import { computeTrends, estimatedOneRepMax } from "@/lib/tools/progress";
import { ProgressCharts } from "@/components/progress-charts";
import { WorkoutForm } from "@/components/workout-form";
import {
  clearWorkoutsAction,
  deleteWorkoutAction,
  loadDemoDataAction,
} from "./actions";

function mondayOf(dateIso: string): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  const day = date.getUTCDay();
  const diff = day === 0 ? 6 : day - 1;
  date.setUTCDate(date.getUTCDate() - diff);
  return date.toISOString().slice(0, 10);
}

function shortDate(dateIso: string): string {
  return new Date(`${dateIso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default async function DashboardPage() {
  const user = await requireUser();
  const db = getDb();
  const [rows, profileRows] = await Promise.all([
    db
      .select()
      .from(workouts)
      .where(eq(workouts.userId, user.id))
      .orderBy(desc(workouts.performedOn), desc(workouts.createdAt)),
    db.select().from(profiles).where(eq(profiles.userId, user.id)).limit(1),
  ]);
  const profile = profileRows[0];
  const trend = computeTrends(
    rows.map((row) => ({
      id: row.id,
      performedOn: row.performedOn,
      exercise: row.exercise,
      weightKg: row.weightKg,
      reps: row.reps,
      sets: row.sets,
      notes: row.notes,
    })),
  );

  const weeks = new Map<string, number>();
  for (const row of rows) {
    const week = mondayOf(row.performedOn);
    weeks.set(week, (weeks.get(week) ?? 0) + row.weightKg * row.reps * row.sets);
  }
  const volume = [...weeks.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([week, value]) => ({ label: shortDate(week), value: Math.round(value) }));

  const topExercises = [...trend.exercises].sort((a, b) => b.sessions - a.sessions).slice(0, 3);
  const allDates = new Set<string>();
  for (const exercise of topExercises) {
    for (const row of rows.filter((entry) => entry.exercise === exercise.exercise)) {
      allDates.add(row.performedOn);
    }
  }
  const e1rmLabels = [...allDates].sort().map(shortDate);
  const series = topExercises.map((exercise) => ({
    name: exercise.exercise,
    values: [...allDates]
      .sort()
      .map((date) => {
        const entries = rows.filter((row) => row.exercise === exercise.exercise && row.performedOn === date);
        if (!entries.length) return null;
        return Math.max(...entries.map((entry) => estimatedOneRepMax(entry.weightKg, entry.reps)));
      }),
  }));

  const bestLifts = [...trend.exercises].sort((a, b) => b.bestE1rm - a.bestE1rm).slice(0, 3);

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300/80">Tracker</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">Welcome back{user.name ? `, ${user.name.split(" ")[0]}` : ""}</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Log your lifts, watch progress, then ask the training crew for a Safety-Critic-reviewed plan.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/coach" className="btn-primary">
            <Sparkles className="size-4" /> Ask your coach
          </Link>
          <Link href="/meals" className="btn-secondary">
            Plan meals
          </Link>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card card-pad">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Workouts</p>
            <Dumbbell className="size-4 text-emerald-300" />
          </div>
          <p className="mt-2 text-3xl font-bold text-white">{trend.totalWorkouts}</p>
          <p className="mt-1 text-xs text-slate-500">across {trend.weeksCovered} weeks</p>
        </div>
        <div className="card card-pad">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tracked lifts</p>
            <TrendingUp className="size-4 text-sky-300" />
          </div>
          <p className="mt-2 text-3xl font-bold text-white">{trend.exercises.length}</p>
          <p className="mt-1 text-xs text-slate-500">
            {trend.exercises.filter((exercise) => exercise.stalled).length} stalling
          </p>
        </div>
        <div className="card card-pad">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Best e1RM</p>
            <Target className="size-4 text-amber-300" />
          </div>
          <p className="mt-2 text-3xl font-bold text-white">
            {bestLifts[0] ? `${Math.round(bestLifts[0].bestE1rm)} kg` : "—"}
          </p>
          <p className="mt-1 truncate text-xs text-slate-500">{bestLifts[0]?.exercise ?? "Log a lift to begin"}</p>
        </div>
        <div className="card card-pad">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Meal goals</p>
            <CalendarDays className="size-4 text-fuchsia-300" />
          </div>
          <p className="mt-2 text-3xl font-bold text-white">{profile?.calorieTarget ?? 2000}</p>
          <p className="mt-1 text-xs text-slate-500">
            kcal · {profile?.proteinTarget ?? 120} g protein · ${((profile?.weeklyBudgetCents ?? 6000) / 100).toFixed(0)}/wk
          </p>
        </div>
      </section>

      <section className="card card-pad">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="section-title">Progress</h2>
            <p className="muted mt-0.5">Weekly volume and estimated one-rep max from your logged workouts.</p>
          </div>
          <Link href="/coach" className="text-sm font-semibold text-emerald-300 hover:text-emerald-200">
            Read the trend report →
          </Link>
        </div>
        {rows.length ? (
          <ProgressCharts volume={volume} e1rmLabels={e1rmLabels} series={series} />
        ) : (
          <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
            <p className="text-sm font-semibold text-slate-300">No workouts yet</p>
            <p className="mt-1 text-xs text-slate-500">Log one on the right, or load the demo data to see the charts.</p>
          </div>
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <section className="card card-pad">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="section-title">Recent workouts</h2>
              <p className="muted mt-0.5">Newest first. Delete mistakes here.</p>
            </div>
            <span className="chip">{rows.length} total</span>
          </div>
          {rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="pb-2 pr-3 font-semibold">Date</th>
                    <th className="pb-2 pr-3 font-semibold">Exercise</th>
                    <th className="pb-2 pr-3 font-semibold">Load</th>
                    <th className="pb-2 pr-3 font-semibold">Sets × reps</th>
                    <th className="pb-2 font-semibold">Note</th>
                    <th className="pb-2" />
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 12).map((row) => (
                    <tr key={row.id} className="border-b border-white/5 last:border-0">
                      <td className="py-2.5 pr-3 text-slate-400">{shortDate(row.performedOn)}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-200">{row.exercise}</td>
                      <td className="py-2.5 pr-3 text-slate-300">{row.weightKg} kg</td>
                      <td className="py-2.5 pr-3 text-slate-400">
                        {row.sets} × {row.reps}
                      </td>
                      <td className="max-w-[220px] truncate py-2.5 pr-3 text-xs text-slate-500">{row.notes ?? "—"}</td>
                      <td className="py-2.5 text-right">
                        <form action={deleteWorkoutAction}>
                          <input type="hidden" name="id" value={row.id} />
                          <button
                            type="submit"
                            aria-label={`Delete ${row.exercise}`}
                            className="rounded-lg p-1.5 text-slate-600 transition hover:bg-rose-500/10 hover:text-rose-300"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Your history will appear here.</p>
          )}
        </section>

        <div className="space-y-6">
          <section className="card card-pad">
            <h2 className="section-title">Log a workout</h2>
            <p className="muted mt-0.5 mb-4">Weight is the top-set load. Progress is computed from estimated 1RM.</p>
            <WorkoutForm />
          </section>

          <section className="card card-pad">
            <h2 className="section-title">Demo data</h2>
            <p className="muted mt-0.5">
              Load 8 weeks of sample training: one improving squat, one improving bench, a stalled press with a pain
              note, and a new deadlift.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <form action={loadDemoDataAction}>
                <button type="submit" className="btn-secondary">
                  Load demo training
                </button>
              </form>
              {rows.length ? (
                <form action={clearWorkoutsAction}>
                  <button type="submit" className="btn-danger">
                    Clear history
                  </button>
                </form>
              ) : null}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
              Demo data replaces your current workout history. This app is for education, not medical advice.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
