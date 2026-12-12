import { desc, eq } from "drizzle-orm";
import { Apple, ChefHat, GitMerge, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { plans, profiles } from "@/lib/db/schema";
import { getUsageToday } from "@/lib/limits";
import type { Constraints } from "@/lib/types";
import { MealPlanner, type SavedPlan } from "@/components/meal-planner";

export const dynamic = "force-dynamic";

function statusClasses(status: string): string {
  if (status === "approved") return "border-sky-400/30 bg-sky-400/10 text-sky-200";
  if (status === "withheld") return "border-rose-400/30 bg-rose-400/10 text-rose-200";
  if (status === "rejected") return "border-slate-400/30 bg-slate-400/10 text-slate-300";
  if (status === "flagged") return "border-amber-400/30 bg-amber-400/10 text-amber-200";
  return "border-emerald-400/30 bg-emerald-400/10 text-emerald-200";
}

const crew = [
  { name: "Profile", icon: Sparkles, text: "Structures goals" },
  { name: "Chef", icon: ChefHat, text: "Drafts & revises" },
  { name: "Nutrition", icon: Apple, text: "Checks macros" },
  { name: "Safety", icon: ShieldCheck, text: "Blocks allergens" },
  { name: "Budget", icon: Wallet, text: "Prices groceries" },
  { name: "Orchestrator", icon: GitMerge, text: "Runs the loop" },
];

export default async function MealsPage() {
  const user = await requireUser();
  const db = getDb();
  const [profileRows, planRows, usage] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.userId, user.id)).limit(1),
    db.select().from(plans).where(eq(plans.userId, user.id)).orderBy(desc(plans.createdAt)).limit(10),
    getUsageToday(user.id),
  ]);
  const profile = profileRows[0];
  const defaults: Constraints = {
    calorieTarget: profile?.calorieTarget ?? 2000,
    proteinTarget: profile?.proteinTarget ?? 120,
    weeklyBudgetUsd: (profile?.weeklyBudgetCents ?? 6000) / 100,
    allergies: profile?.allergies ?? [],
    diet: profile?.diet ?? "omnivore",
    dislikes: profile?.dislikes ?? [],
    notes: profile?.notes ?? undefined,
  };
  const latest = planRows[0];
  const initialPlan: SavedPlan | null = latest
    ? {
        id: latest.id,
        status: latest.status,
        constraints: latest.constraints,
        days: latest.days,
        grocery: latest.grocery,
        totals: latest.totals,
        issues: latest.issues,
        reports: latest.reports,
        provider: latest.provider,
        model: latest.model,
        createdAt: latest.createdAt.toISOString(),
      }
    : null;

  return (
    <div className="space-y-7">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300/80">Meal crew</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">Meals</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-400">
          A Chef drafts a 7-day plan. Nutrition, Safety and Budget critics review it independently. The Orchestrator
          sends feedback back to the Chef until all three pass or the 3-round limit is reached. A draft is saved
          automatically, but nothing is approved until you sign off.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {crew.map((member) => (
            <span key={member.name} className="chip">
              <member.icon className="size-3.5 text-emerald-300" />
              <span className="font-semibold text-slate-200">{member.name}</span>
              <span className="text-slate-500">· {member.text}</span>
            </span>
          ))}
        </div>
      </header>

      <MealPlanner defaults={defaults} initialPlan={initialPlan} remaining={usage.remaining} />

      {planRows.length > 1 ? (
        <section className="card card-pad">
          <h2 className="section-title">Recent plans</h2>
          <p className="muted mt-0.5 mb-4">Every generation is stored with its critic reports and status.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="pb-2 pr-3 font-semibold">Created</th>
                  <th className="pb-2 pr-3 font-semibold">Status</th>
                  <th className="pb-2 pr-3 font-semibold">Avg kcal</th>
                  <th className="pb-2 pr-3 font-semibold">Est. cost</th>
                  <th className="pb-2 pr-3 font-semibold">Provider</th>
                  <th className="pb-2 font-semibold">Issues</th>
                </tr>
              </thead>
              <tbody>
                {planRows.map((plan) => (
                  <tr key={plan.id} className="border-b border-white/5 last:border-0">
                    <td className="py-2.5 pr-3 text-slate-400">{plan.createdAt.toLocaleString()}</td>
                    <td className="py-2.5 pr-3">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusClasses(plan.status)}`}>
                        {plan.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">{plan.totals.avgKcal}</td>
                    <td className="py-2.5 pr-3 text-slate-300">${plan.totals.totalCostUsd.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 text-slate-500">{plan.provider ?? "offline"}</td>
                    <td className="py-2.5 text-slate-500">{plan.issues.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
