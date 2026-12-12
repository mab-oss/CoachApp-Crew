import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  ShieldCheck,
  ShieldX,
  Sparkles,
  XCircle,
} from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { runs } from "@/lib/db/schema";
import { getUsageToday } from "@/lib/limits";
import type { TrainingRunResult } from "@/lib/types";
import { CoachAsk } from "@/components/coach-ask";
import { TraceTimeline } from "@/components/trace-timeline";
import { decideTrainingRunAction } from "./actions";

function statusBadge(status: string) {
  if (status === "passed") return { label: "Safety approved", classes: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200", icon: CheckCircle2 };
  if (status === "accepted") return { label: "Accepted", classes: "border-sky-400/30 bg-sky-400/10 text-sky-200", icon: CheckCircle2 };
  if (status === "rejected") return { label: "Rejected", classes: "border-slate-400/30 bg-slate-400/10 text-slate-300", icon: XCircle };
  if (status === "withheld") return { label: "Withheld", classes: "border-rose-400/30 bg-rose-400/10 text-rose-200", icon: ShieldX };
  return { label: "Flagged", classes: "border-amber-400/30 bg-amber-400/10 text-amber-200", icon: AlertTriangle };
}

export default async function CoachPage({ searchParams }: { searchParams: Promise<{ run?: string }> }) {
  const user = await requireUser();
  const { run: runId } = await searchParams;
  const db = getDb();
  const [history, usage] = await Promise.all([
    db.select().from(runs).where(eq(runs.userId, user.id)).orderBy(desc(runs.createdAt)).limit(20),
    getUsageToday(user.id),
  ]);
  const trainingRuns = history.filter((run) => run.kind === "training");
  const selected = trainingRuns.find((run) => run.id === runId) ?? trainingRuns[0];
  const result =
    selected?.result && "proposals" in selected.result ? (selected.result as TrainingRunResult) : null;
  const badge = selected ? statusBadge(selected.status) : null;

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300/80">Training crew</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">Coach</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-400">
            Analyst reads the facts, Planner proposes adjustments, and the Safety Critic checks step sizes, pain notes
            and evidence. You approve the final plan.
          </p>
        </div>
        <span className="chip">
          <ShieldCheck className="size-3.5 text-emerald-300" /> Safety Critic enabled
        </span>
      </header>

      <div className="grid gap-6 xl:grid-cols-[1.45fr_0.55fr]">
        <div className="space-y-6">
          {result && selected ? (
            <>
              <section className="card card-pad">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="section-title">Trend report</h2>
                      {badge ? (
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.classes}`}>
                          <badge.icon className="size-3" /> {badge.label}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">{result.trend.headline}</p>
                  </div>
                  <div className="text-right text-[11px] text-slate-500">
                    <p>{new Date(selected.createdAt).toLocaleString()}</p>
                    <p>
                      {selected.rounds} round{selected.rounds === 1 ? "" : "s"} · {selected.provider ?? "offline"} ·{" "}
                      {selected.model ?? "rules"}
                    </p>
                  </div>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  {[
                    { label: "Workouts", value: result.trend.totalWorkouts },
                    { label: "Weeks", value: result.trend.weeksCovered },
                    { label: "Lifts", value: result.trend.exercises.length },
                    { label: "Stalled", value: result.trend.exercises.filter((exercise) => exercise.stalled).length },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{stat.label}</p>
                      <p className="text-xl font-bold text-white">{stat.value}</p>
                    </div>
                  ))}
                </div>
                {result.trend.exercises.length ? (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-500">
                          <th className="pb-2 pr-3 font-semibold">Lift</th>
                          <th className="pb-2 pr-3 font-semibold">Sessions</th>
                          <th className="pb-2 pr-3 font-semibold">Best e1RM</th>
                          <th className="pb-2 pr-3 font-semibold">4-week change</th>
                          <th className="pb-2 pr-3 font-semibold">Weeks since PR</th>
                          <th className="pb-2 font-semibold">Flag</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.trend.exercises.map((exercise) => (
                          <tr key={exercise.exercise} className="border-b border-white/5 last:border-0">
                            <td className="py-2 pr-3 font-medium text-slate-200">{exercise.exercise}</td>
                            <td className="py-2 pr-3 text-slate-400">{exercise.sessions}</td>
                            <td className="py-2 pr-3 text-slate-300">{exercise.bestE1rm} kg</td>
                            <td className={`py-2 pr-3 ${exercise.changeOver4Weeks >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                              {exercise.changeOver4Weeks >= 0 ? "+" : ""}
                              {exercise.changeOver4Weeks} kg
                            </td>
                            <td className="py-2 pr-3 text-slate-400">{exercise.weeksSincePr}</td>
                            <td className="py-2">
                              {exercise.stalled ? (
                                <span className="chip border-amber-400/30 bg-amber-400/10 text-amber-200">stalled</span>
                              ) : exercise.improving ? (
                                <span className="chip border-emerald-400/30 bg-emerald-400/10 text-emerald-200">improving</span>
                              ) : (
                                <span className="chip">steady</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </section>

              <section className="card card-pad">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="section-title">Adjustment proposals</h2>
                    <p className="muted mt-0.5">The Planner&apos;s proposals, with the Safety Critic review attached.</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      result.safety.pass
                        ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
                        : "border-rose-400/30 bg-rose-400/10 text-rose-200"
                    }`}
                  >
                    <ShieldCheck className="size-3.5" /> Safety {result.safety.pass ? "approved" : "flagged"}
                  </span>
                </div>
                {result.proposals.length ? (
                  <div className="space-y-3">
                    {result.proposals.map((proposal) => (
                      <div key={proposal.exercise} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-slate-100">{proposal.exercise}</p>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-slate-400">
                              {proposal.currentTopSetKg ?? "—"} kg → <span className="font-semibold text-white">{proposal.suggestedKg ?? "—"} kg</span>
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-semibold ${
                                proposal.changeKg > 0
                                  ? "bg-emerald-400/10 text-emerald-300"
                                  : proposal.changeKg < 0
                                    ? "bg-amber-400/10 text-amber-300"
                                    : "bg-slate-400/10 text-slate-300"
                              }`}
                            >
                              {proposal.changeKg > 0 ? "+" : ""}
                              {proposal.changeKg} kg
                            </span>
                            <span className="chip">{proposal.kind.replace("_", " ")}</span>
                          </div>
                        </div>
                        <p className="mt-2 text-sm text-slate-300">{proposal.rationale}</p>
                        <ul className="mt-2 space-y-0.5 text-[11px] text-slate-500">
                          {proposal.evidence.map((item) => (
                            <li key={item}>• {item}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">No proposals — log workouts first.</p>
                )}

                {result.safety.issues.length ? (
                  <div className="mt-4 space-y-1.5">
                    {result.safety.issues.map((issue, index) => (
                      <p
                        key={`${issue.code}-${index}`}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          issue.severity === "fail"
                            ? "border-rose-400/25 bg-rose-400/[0.06] text-rose-200"
                            : "border-amber-400/25 bg-amber-400/[0.06] text-amber-200"
                        }`}
                      >
                        {issue.message}
                      </p>
                    ))}
                  </div>
                ) : null}

                {selected.status !== "accepted" && selected.status !== "rejected" ? (
                  <div className="mt-5 flex flex-wrap gap-2">
                    <form action={decideTrainingRunAction}>
                      <input type="hidden" name="id" value={selected.id} />
                      <input type="hidden" name="decision" value="accepted" />
                      <button type="submit" className="btn-primary" disabled={!result.safety.pass}>
                        <CheckCircle2 className="size-4" /> Accept plan
                      </button>
                    </form>
                    <form action={decideTrainingRunAction}>
                      <input type="hidden" name="id" value={selected.id} />
                      <input type="hidden" name="decision" value="rejected" />
                      <button type="submit" className="btn-secondary">
                        <XCircle className="size-4" /> Reject
                      </button>
                    </form>
                  </div>
                ) : (
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    This proposal was {selected.status}.
                  </p>
                )}
              </section>

              {result.weeklyPlan ? (
                <section className="card card-pad">
                  <h2 className="section-title">Weekly training plan</h2>
                  <p className="muted mt-0.5 mb-4">A simple 3-day structure built from the approved adjustments.</p>
                  <div className="grid gap-3 md:grid-cols-3">
                    {result.weeklyPlan.days.map((day) => (
                      <div key={day.day} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300/80">{day.day}</p>
                        <p className="mt-1 font-semibold text-white">{day.focus}</p>
                        <ul className="mt-3 space-y-2">
                          {day.exercises.map((exercise) => (
                            <li key={`${day.day}-${exercise.name}`}>
                              <p className="text-sm text-slate-200">{exercise.name}</p>
                              <p className="text-[11px] text-slate-500">
                                {exercise.sets} × {exercise.reps}
                                {exercise.note ? ` · ${exercise.note}` : ""}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className="card card-pad">
                <details>
                  <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-200">
                    <History className="size-4 text-slate-400" /> Agent trace (Analyst → Planner → Safety Critic)
                  </summary>
                  <div className="mt-4">
                    <TraceTimeline events={result.trace} />
                  </div>
                </details>
              </section>
            </>
          ) : (
            <section className="card card-pad">
              <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
                <Sparkles className="mx-auto size-8 text-emerald-300/70" />
                <p className="mt-3 text-sm font-semibold text-slate-200">No coach runs yet</p>
                <p className="mt-1 text-xs text-slate-500">
                  Log a few workouts, then ask “How am I doing?” to start the training crew.
                </p>
                <Link href="/dashboard" className="btn-secondary mt-4">
                  Go to tracker
                </Link>
              </div>
            </section>
          )}
        </div>

        <aside className="space-y-6">
          <section className="card card-pad">
            <CoachAsk remaining={usage.remaining} />
          </section>

          <section className="card card-pad">
            <div className="mb-3 flex items-center gap-2">
              <Clock className="size-4 text-slate-400" />
              <h2 className="text-sm font-semibold text-white">Recent runs</h2>
            </div>
            {trainingRuns.length ? (
              <ul className="space-y-2">
                {trainingRuns.slice(0, 8).map((run) => {
                  const runBadge = statusBadge(run.status);
                  const runResult = run.result && "trend" in run.result ? (run.result as TrainingRunResult) : null;
                  return (
                    <li key={run.id}>
                      <Link
                        href={`/coach?run=${run.id}`}
                        className={`block rounded-xl border px-3 py-2 transition ${
                          selected?.id === run.id
                            ? "border-emerald-400/30 bg-emerald-400/[0.07]"
                            : "border-white/10 bg-white/[0.02] hover:bg-white/[0.05]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-200">
                            {new Date(run.createdAt).toLocaleDateString()}
                          </p>
                          <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold ${runBadge.classes}`}>
                            {runBadge.label}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                          {runResult?.trend.headline ?? "No trend data"}
                        </p>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">The history will appear here.</p>
            )}
          </section>

          <section className="card card-pad">
            <p className="text-[11px] leading-relaxed text-slate-500">
              Safety rules: step-size limits, pain or injury notes, and every claim must be backed by logged data.
              Proposals are educational and not medical advice. See a professional for persistent pain.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
