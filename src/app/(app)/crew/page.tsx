import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Activity, ChefHat, Clock, Dumbbell, GitMerge, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { runs } from "@/lib/db/schema";
import type { MealRunResult, TrainingRunResult } from "@/lib/types";
import { TraceTimeline } from "@/components/trace-timeline";

export const dynamic = "force-dynamic";

function statusClasses(status: string): string {
  if (status === "passed" || status === "accepted") return "border-emerald-400/30 bg-emerald-400/10 text-emerald-200";
  if (status === "withheld" || status === "failed") return "border-rose-400/30 bg-rose-400/10 text-rose-200";
  if (status === "flagged") return "border-amber-400/30 bg-amber-400/10 text-amber-200";
  return "border-slate-400/30 bg-slate-400/10 text-slate-300";
}

export default async function CrewPage() {
  const user = await requireUser();
  const rows = await getDb()
    .select()
    .from(runs)
    .where(eq(runs.userId, user.id))
    .orderBy(desc(runs.createdAt))
    .limit(30);

  const mealRuns = rows.filter((row) => row.kind === "meal");
  const avgRounds = rows.length ? Math.round((rows.reduce((sum, row) => sum + row.rounds, 0) / rows.length) * 10) / 10 : 0;
  const offline = rows.filter((row) => (row.provider ?? "offline") === "offline").length;
  const totalCost = rows.reduce((sum, row) => sum + row.costUsd, 0);

  return (
    <div className="space-y-7">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300/80">Audit trail</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">Crew activity</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-400">
          Every handoff, critic objection and revision is stored so a run can be replayed. This is the evidence that the
          plan came from a collaboration loop, not a single prompt.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total runs", value: rows.length, icon: Activity },
          { label: "Meal runs", value: mealRuns.length, icon: ChefHat },
          { label: "Avg rounds", value: avgRounds, icon: GitMerge },
          { label: "Offline runs", value: `${offline}/${rows.length}`, icon: ShieldCheck },
        ].map((stat) => (
          <div key={stat.label} className="card card-pad">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{stat.label}</p>
              <stat.icon className="size-4 text-emerald-300" />
            </div>
            <p className="mt-2 text-3xl font-bold text-white">{stat.value}</p>
          </div>
        ))}
      </section>

      <section className="card card-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-300">
            Recorded API cost: <span className="font-semibold text-white">${totalCost.toFixed(3)}</span>
          </p>
          <p className="text-xs text-slate-500">Runs over 45 s or $0.15 switch to the offline crew automatically.</p>
        </div>
      </section>

      <div className="space-y-4">
        {rows.length ? (
          rows.map((run) => {
            const result = run.result;
            const isMeal = run.kind === "meal";
            const meal = result && "reports" in result ? (result as MealRunResult) : null;
            const training = result && "proposals" in result ? (result as TrainingRunResult) : null;
            return (
              <section key={run.id} className="card card-pad">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="grid size-9 place-items-center rounded-xl border border-white/10 bg-white/5 text-emerald-300">
                      {isMeal ? <ChefHat className="size-4" /> : <Dumbbell className="size-4" />}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-white">{isMeal ? "Meal crew" : "Training crew"}</p>
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusClasses(run.status)}`}>
                          {run.status}
                        </span>
                        <span className="chip">{run.provider ?? "offline"}{run.model ? ` · ${run.model}` : ""}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {new Date(run.createdAt).toLocaleString()} · {run.rounds} round{run.rounds === 1 ? "" : "s"} ·{" "}
                        {run.durationMs} ms · ${run.costUsd.toFixed(4)}
                      </p>
                      <p className="mt-2 max-w-3xl text-sm text-slate-300">
                        {meal
                          ? meal.stopReason === "pass"
                            ? `All checks passed. Est. $${meal.nutrition?.totalCostUsd.toFixed(2) ?? "—"}, avg ${meal.nutrition?.avgKcal ?? "—"} kcal.`
                            : meal.stopReason === "safety_blocked"
                              ? "Withheld: safety still failed after the round limit."
                              : `Round limit reached with ${meal.issues.length} unresolved issue(s).`
                          : training
                            ? training.trend.headline
                            : "No result recorded."}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={isMeal ? "/meals" : `/coach?run=${run.id}`}
                    className="text-xs font-semibold text-emerald-300 hover:text-emerald-200"
                  >
                    Open {isMeal ? "meal plan" : "coach run"} →
                  </Link>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 text-[11px] text-slate-500">
                  {meal
                    ? meal.reports.map((report) => (
                        <span
                          key={report.critic}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${
                            report.pass
                              ? "border-emerald-400/25 bg-emerald-400/5 text-emerald-300"
                              : "border-rose-400/25 bg-rose-400/5 text-rose-300"
                          }`}
                        >
                          {report.critic} {report.pass ? "pass" : "fail"}
                        </span>
                      ))
                    : training
                      ? [
                          <span key="safety" className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${training.safety.pass ? "border-emerald-400/25 bg-emerald-400/5 text-emerald-300" : "border-rose-400/25 bg-rose-400/5 text-rose-300"}`}>
                            <ShieldCheck className="size-3" /> Safety {training.safety.pass ? "approved" : "flagged"}
                          </span>,
                        ]
                      : null}
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5">
                    <Clock className="size-3" /> {run.tokensIn + run.tokensOut} tokens
                  </span>
                </div>

                <details className="mt-4">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-400 hover:text-slate-200">
                    Show {run.trace.length} recorded event{run.trace.length === 1 ? "" : "s"}
                  </summary>
                  <div className="mt-3">
                    <TraceTimeline events={run.trace} compact />
                  </div>
                </details>
              </section>
            );
          })
        ) : (
          <section className="card card-pad">
            <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
              <GitMerge className="mx-auto size-8 text-emerald-300/70" />
              <p className="mt-3 text-sm font-semibold text-slate-200">No crew runs recorded</p>
              <p className="mt-1 text-xs text-slate-500">Generate a meal plan or ask the coach to start the loop.</p>
              <div className="mt-4 flex justify-center gap-2">
                <Link href="/meals" className="btn-primary">Plan meals</Link>
                <Link href="/coach" className="btn-secondary">Ask coach</Link>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
