"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Apple,
  CheckCircle2,
  ChefHat,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import {
  ALLERGENS,
  ALLERGEN_LABELS,
  DIETS,
  DIET_LABELS,
  type Allergen,
  type Constraints,
  type CriticIssue,
  type CriticReport,
  type DayName,
  type Diet,
  type DraftPlan,
  type GroceryItem,
  type MealRunResult,
  type NutritionSummary,
  type PlanDay,
  type TraceEvent,
} from "@/lib/types";
import { TraceTimeline } from "./trace-timeline";

export type SavedPlan = {
  id: string;
  status: string;
  constraints: Constraints;
  days: DraftPlan;
  grocery: GroceryItem[];
  totals: NutritionSummary;
  issues: CriticIssue[];
  reports: CriticReport[];
  provider: string | null;
  model: string | null;
  createdAt: string;
};

type FormState = {
  calorieTarget: string;
  proteinTarget: string;
  weeklyBudgetUsd: string;
  diet: Diet;
  allergies: Allergen[];
  dislikes: string;
  notes: string;
};

function statusStyle(status: string) {
  if (status === "approved") return "border-sky-400/30 bg-sky-400/10 text-sky-200";
  if (status === "withheld") return "border-rose-400/30 bg-rose-400/10 text-rose-200";
  if (status === "rejected") return "border-slate-400/30 bg-slate-400/10 text-slate-300";
  if (status === "flagged") return "border-amber-400/30 bg-amber-400/10 text-amber-200";
  return "border-emerald-400/30 bg-emerald-400/10 text-emerald-200";
}

function statusLabel(status: string) {
  if (status === "approved") return "Approved";
  if (status === "withheld") return "Withheld";
  if (status === "rejected") return "Rejected";
  if (status === "flagged") return "Flagged issues";
  if (status === "passed") return "All checks passed";
  return "Draft";
}

function planFromResult(result: MealRunResult, planId: string | null): SavedPlan | null {
  if (!result.plan) return null;
  return {
    id: planId ?? "",
    status: result.status,
    constraints: result.constraints,
    days: result.plan,
    grocery: result.nutrition?.grocery ?? [],
    totals:
      result.nutrition ?? {
        days: [],
        avgKcal: 0,
        avgProtein: 0,
        avgCostPerDay: 0,
        totalCostUsd: 0,
        grocery: [],
      },
    issues: result.issues,
    reports: result.reports,
    provider: result.provider,
    model: result.model,
    createdAt: new Date().toISOString(),
  };
}

export function MealPlanner({
  defaults,
  initialPlan,
  remaining: initialRemaining,
}: {
  defaults: Constraints;
  initialPlan: SavedPlan | null;
  remaining: number;
}) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    calorieTarget: String(defaults.calorieTarget),
    proteinTarget: String(defaults.proteinTarget),
    weeklyBudgetUsd: String(defaults.weeklyBudgetUsd),
    diet: defaults.diet,
    allergies: defaults.allergies,
    dislikes: defaults.dislikes.join(", "),
    notes: defaults.notes ?? "",
  });
  const [plan, setPlan] = useState<SavedPlan | null>(initialPlan);
  const [trace, setTrace] = useState<TraceEvent[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(initialRemaining);
  const [editing, setEditing] = useState(false);
  const [editDays, setEditDays] = useState<PlanDay[]>([]);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const traceRef = useRef<HTMLDivElement>(null);

  const rounds = useMemo(() => (trace.length ? Math.max(...trace.map((event) => event.round)) : 0), [trace]);
  const failureIssues = plan?.issues ?? [];

  const toggleAllergen = (allergen: Allergen) => {
    setForm((current) => ({
      ...current,
      allergies: current.allergies.includes(allergen)
        ? current.allergies.filter((item) => item !== allergen)
        : [...current.allergies, allergen],
    }));
  };

  const constraintsFromForm = (): Constraints => ({
    calorieTarget: Number(form.calorieTarget),
    proteinTarget: Number(form.proteinTarget),
    weeklyBudgetUsd: Number(form.weeklyBudgetUsd),
    diet: form.diet,
    allergies: form.allergies,
    dislikes: form.dislikes
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    notes: form.notes.trim() || undefined,
  });

  const handleGenerate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (running) return;
    setRunning(true);
    setError(null);
    setNotice(null);
    setTrace([]);
    setEditing(false);
    try {
      const response = await fetch("/api/meals/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(constraintsFromForm()),
      });
      if (!response.ok || !response.body) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error ?? "Could not start the meal crew.");
        setRunning(false);
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let done = false;
      while (!done) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith("data:")) continue;
          const payload = JSON.parse(line.slice(5).trim()) as
            | { type: "start"; usage: { used: number; limit: number; remaining: number } }
            | { type: "trace"; event: TraceEvent }
            | { type: "done"; result: MealRunResult; planId: string | null; runId: string | null }
            | { type: "error"; message: string; code?: string };
          if (payload.type === "start") {
            setRemaining(payload.usage.remaining);
          } else if (payload.type === "trace") {
            setTrace((current) => [...current, payload.event]);
          } else if (payload.type === "done") {
            const nextPlan = planFromResult(payload.result, payload.planId);
            if (nextPlan) setPlan(nextPlan);
            if (payload.result.status === "withheld") {
              setError("The plan was withheld because a safety check still failed. Relax an allergy or diet constraint and try again.");
            } else if (payload.result.status === "flagged") {
              setNotice("Round limit reached. The best plan is shown with unresolved issues flagged.");
            } else {
              setNotice(`All three critics passed in ${payload.result.rounds} round${payload.result.rounds === 1 ? "" : "s"}. Review and approve it below.`);
            }
            done = true;
            router.refresh();
          } else if (payload.type === "error") {
            setError(payload.message);
            if (payload.code === "limit") setRemaining(0);
            done = true;
          }
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The meal crew failed.");
    } finally {
      setRunning(false);
    }
  };

  const startEdit = () => {
    if (!plan) return;
    setEditDays(JSON.parse(JSON.stringify(plan.days.days)) as PlanDay[]);
    setEditing(true);
    setError(null);
    setNotice(null);
  };

  const updateGrams = (dayIndex: number, mealIndex: number, ingredientIndex: number, grams: number) => {
    setEditDays((current) =>
      current.map((day, d) =>
        d !== dayIndex
          ? day
          : {
              ...day,
              meals: day.meals.map((meal, m) =>
                m !== mealIndex
                  ? meal
                  : {
                      ...meal,
                      ingredients: meal.ingredients.map((ingredient, i) =>
                        i === ingredientIndex ? { ...ingredient, grams } : ingredient,
                      ),
                    },
              ),
            },
      ),
    );
  };

  const saveEdits = async () => {
    if (!plan?.id) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/plans/${plan.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "edit", days: editDays }),
      });
      const data = (await response.json()) as { plan?: SavedPlan | null; error?: string; safe?: boolean };
      if (!response.ok) {
        setError(data.error ?? "Could not save the edits.");
        return;
      }
      if (data.plan) {
        setPlan({ ...data.plan, createdAt: plan.createdAt });
        if (data.safe) {
          setNotice("Edits saved and re-checked by all three critics.");
          setEditing(false);
        } else {
          setError("Safety check failed after editing. The plan was withheld.");
        }
        router.refresh();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save edits.");
    } finally {
      setSaving(false);
    }
  };

  const planAction = async (action: "approve" | "reject") => {
    if (!plan?.id) return;
    setBusyAction(action);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/plans/${plan.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await response.json()) as { plan?: SavedPlan | null; error?: string };
      if (!response.ok) {
        setError(data.error ?? `Could not ${action} the plan.`);
        return;
      }
      if (data.plan) {
        setPlan({ ...data.plan, createdAt: plan.createdAt });
        setNotice(action === "approve" ? "Plan approved and saved." : "Plan rejected. Adjust the constraints and run the crew again.");
        router.refresh();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Plan action failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const dayTotals = (day: DayName) => plan?.totals.days.find((entry) => entry.day === day);
  const withheld = plan?.status === "withheld";
  const approved = plan?.status === "approved";
  const rejected = plan?.status === "rejected";
  const showPlan = Boolean(plan && plan.days.days.length && !withheld);

  return (
    <div className="space-y-6">
      <form onSubmit={handleGenerate} className="card card-pad">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title">Meal constraints</h2>
            <p className="muted mt-0.5">The Profile agent turns these into structured constraints for the Chef.</p>
          </div>
          <span className="chip">{remaining} of 30 runs left today</span>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label" htmlFor="calorieTarget">
              Calories / day
            </label>
            <input
              id="calorieTarget"
              type="number"
              min={1200}
              max={5000}
              required
              className="input"
              value={form.calorieTarget}
              onChange={(event) => setForm({ ...form, calorieTarget: event.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="proteinTarget">
              Protein / day (g)
            </label>
            <input
              id="proteinTarget"
              type="number"
              min={40}
              max={300}
              required
              className="input"
              value={form.proteinTarget}
              onChange={(event) => setForm({ ...form, proteinTarget: event.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="weeklyBudget">
              Weekly budget ($)
            </label>
            <input
              id="weeklyBudget"
              type="number"
              min={10}
              max={1000}
              step={1}
              required
              className="input"
              value={form.weeklyBudgetUsd}
              onChange={(event) => setForm({ ...form, weeklyBudgetUsd: event.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="diet">
              Diet
            </label>
            <select
              id="diet"
              className="input"
              value={form.diet}
              onChange={(event) => setForm({ ...form, diet: event.target.value as Diet })}
            >
              {DIETS.map((diet) => (
                <option key={diet} value={diet}>
                  {DIET_LABELS[diet]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4">
          <p className="label">Allergies</p>
          <div className="flex flex-wrap gap-2">
            {ALLERGENS.map((allergen) => {
              const active = form.allergies.includes(allergen);
              return (
                <button
                  key={allergen}
                  type="button"
                  onClick={() => toggleAllergen(allergen)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-rose-400/40 bg-rose-400/15 text-rose-200"
                      : "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10"
                  }`}
                >
                  {ALLERGEN_LABELS[allergen]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="dislikes">
              Dislikes (comma separated)
            </label>
            <input
              id="dislikes"
              className="input"
              placeholder="mushrooms, tofu"
              value={form.dislikes}
              onChange={(event) => setForm({ ...form, dislikes: event.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="notes">
              Extra notes for the crew
            </label>
            <input
              id="notes"
              className="input"
              placeholder="Cheap staples, quick breakfasts"
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] leading-relaxed text-slate-500">
            Safety and nutrition checks are done by code, not the model. A plan with an allergen violation is never
            shown. Estimates are not medical advice.
          </p>
          <button type="submit" className="btn-primary shrink-0" disabled={running || remaining <= 0}>
            {running ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {running ? "Crew is working…" : "Generate with crew"}
          </button>
        </div>
      </form>

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {error}
        </div>
      ) : null}
      {notice ? (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.07] px-4 py-3 text-sm text-emerald-200">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> {notice}
        </div>
      ) : null}

      {trace.length ? (
        <section className="card card-pad" ref={traceRef}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="section-title">Crew activity {running ? <span className="text-emerald-300">(live)</span> : null}</h2>
              <p className="muted mt-0.5">
                {rounds} round{rounds === 1 ? "" : "s"} recorded. Every critic objection and Chef revision is stored.
              </p>
            </div>
            {running ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Loader2 className="size-3.5 animate-spin" /> working
              </span>
            ) : (
              <span className="chip">
                <ShieldCheck className="size-3.5 text-emerald-300" /> trace saved
              </span>
            )}
          </div>
          <TraceTimeline events={trace} compact />
        </section>
      ) : null}

      {withheld && plan ? (
        <section className="card card-pad border-rose-400/25">
          <div className="flex items-start gap-3">
            <XCircle className="mt-0.5 size-5 shrink-0 text-rose-300" />
            <div>
              <h2 className="text-lg font-semibold text-rose-200">Plan withheld for safety</h2>
              <p className="mt-1 text-sm text-slate-300">
                The Safety Checker still found an allergen or diet violation after the round limit. A plan with an
                allergen violation is never displayed. Relax a constraint and run the crew again.
              </p>
              <ul className="mt-3 space-y-1 text-xs text-rose-200">
                {failureIssues.map((issue, index) => (
                  <li key={`${issue.code}-${index}`}>• {issue.message}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      {showPlan && plan ? (
        <>
          <section className="card card-pad">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="section-title">7-day meal plan</h2>
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusStyle(plan.status)}`}>
                    {statusLabel(plan.status)}
                  </span>
                  {plan.provider ? <span className="chip">{plan.provider}{plan.model ? ` · ${plan.model}` : ""}</span> : null}
                </div>
                <p className="muted mt-0.5">
                  Estimated ${plan.totals.totalCostUsd.toFixed(2)} · avg {plan.totals.avgKcal} kcal · avg{" "}
                  {plan.totals.avgProtein} g protein
                </p>
              </div>
              {!approved && !rejected ? (
                <div className="flex flex-wrap gap-2">
                  {editing ? (
                    <>
                      <button type="button" className="btn-primary" onClick={saveEdits} disabled={saving}>
                        {saving ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                        Save edits
                      </button>
                      <button type="button" className="btn-secondary" onClick={() => setEditing(false)} disabled={saving}>
                        <X className="size-4" /> Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => planAction("approve")}
                        disabled={busyAction !== null || !plan.id}
                      >
                        {busyAction === "approve" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                        Approve plan
                      </button>
                      <button type="button" className="btn-secondary" onClick={startEdit} disabled={busyAction !== null || !plan.id}>
                        <Pencil className="size-4" /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn-danger"
                        onClick={() => planAction("reject")}
                        disabled={busyAction !== null || !plan.id}
                      >
                        {busyAction === "reject" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
                        Reject
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusStyle(plan.status)}`}>
                  {approved ? <CheckCircle2 className="size-3" /> : <XCircle className="size-3" />} {statusLabel(plan.status)}
                </span>
              )}
            </div>

            {failureIssues.length ? (
              <div className="mt-4 space-y-1.5">
                {failureIssues.map((issue, index) => (
                  <p
                    key={`${issue.code}-${index}`}
                    className="rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2 text-xs text-amber-200"
                  >
                    {issue.message}
                  </p>
                ))}
              </div>
            ) : null}

            <div className="mt-5 grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
              {plan.days.days.map((day, dayIndex) => {
                const totals = dayTotals(day.day);
                return (
                  <div key={day.day} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-white">{day.day}</p>
                      <p className="text-[11px] font-medium text-slate-400">
                        {totals ? `${totals.kcal} kcal · ${totals.protein} g` : ""}
                      </p>
                    </div>
                    <div className="mt-3 space-y-3">
                      {day.meals.map((meal, mealIndex) => (
                        <div key={`${day.day}-${meal.slot}`}>
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300/80">
                            {meal.slot}
                          </p>
                          <p className="text-xs font-medium leading-snug text-slate-200">{meal.name}</p>
                          {editing ? (
                            <div className="mt-1.5 space-y-1">
                              {meal.ingredients.map((ingredient, ingredientIndex) => (
                                <div key={`${ingredient.foodId}-${ingredientIndex}`} className="flex items-center justify-between gap-2">
                                  <span className="truncate text-[11px] text-slate-500">{ingredient.foodName}</span>
                                  <input
                                    type="number"
                                    min={5}
                                    step={5}
                                    value={ingredient.grams}
                                    onChange={(event) =>
                                      updateGrams(dayIndex, mealIndex, ingredientIndex, Number(event.target.value))
                                    }
                                    className="w-16 rounded-lg border border-white/10 bg-slate-950/70 px-1.5 py-0.5 text-right text-[11px] text-slate-200"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                              {meal.ingredients.map((ingredient) => `${ingredient.foodName} ${ingredient.grams} g`).join(" · ")}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
            <section className="card card-pad">
              <div className="mb-4 flex items-center gap-2">
                <Apple className="size-4 text-emerald-300" />
                <h2 className="section-title">Daily nutrition</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-500">
                      <th className="pb-2 pr-3 font-semibold">Day</th>
                      <th className="pb-2 pr-3 font-semibold">kcal</th>
                      <th className="pb-2 pr-3 font-semibold">Protein</th>
                      <th className="pb-2 pr-3 font-semibold">Carbs</th>
                      <th className="pb-2 pr-3 font-semibold">Fat</th>
                      <th className="pb-2 font-semibold">Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.totals.days.map((day) => (
                      <tr key={day.day} className="border-b border-white/5 last:border-0">
                        <td className="py-2 pr-3 font-medium text-slate-200">{day.day}</td>
                        <td className={`py-2 pr-3 ${Math.abs(day.calorieGapPct) <= 10 ? "text-emerald-300" : "text-amber-300"}`}>
                          {day.kcal}
                        </td>
                        <td className={`py-2 pr-3 ${day.proteinGapPct >= -10 ? "text-emerald-300" : "text-amber-300"}`}>
                          {day.protein} g
                        </td>
                        <td className="py-2 pr-3 text-slate-400">{day.carbs} g</td>
                        <td className="py-2 pr-3 text-slate-400">{day.fat} g</td>
                        <td className="py-2 text-slate-400">${day.costUsd.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-[11px] text-slate-500">
                Targets: {plan.constraints.calorieTarget} kcal, {plan.constraints.proteinTarget} g protein,{" "}
                {DIET_LABELS[plan.constraints.diet]} diet.
              </p>
            </section>

            <section className="card card-pad">
              <div className="mb-4 flex items-center gap-2">
                <Wallet className="size-4 text-violet-300" />
                <h2 className="section-title">Grocery list</h2>
              </div>
              <div className="max-h-80 overflow-y-auto pr-1">
                <ul className="space-y-1.5">
                  {plan.grocery.map((item) => (
                    <li key={item.foodId} className="flex items-center justify-between gap-3 text-xs">
                      <span className="truncate text-slate-300">{item.foodName}</span>
                      <span className="shrink-0 text-slate-500">
                        {item.grams} g · ${item.costUsd.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Estimated total</span>
                <span className={`text-lg font-bold ${plan.totals.totalCostUsd <= plan.constraints.weeklyBudgetUsd ? "text-emerald-300" : "text-rose-300"}`}>
                  ${plan.totals.totalCostUsd.toFixed(2)}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Prices are hand-made estimates per 100 g, labelled as such. Actual store prices vary.
              </p>
            </section>
          </div>

          {plan.reports.length ? (
            <section className="card card-pad">
              <details>
                <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-200">
                  <ShieldCheck className="size-4 text-emerald-300" /> Final critic reports
                </summary>
                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  {plan.reports.map((report) => (
                    <div key={report.critic} className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{report.critic}</p>
                      <p className={`mt-1 text-xs font-semibold ${report.pass ? "text-emerald-300" : "text-rose-300"}`}>
                        {report.pass ? "Pass" : "Fail"}
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{report.summary}</p>
                    </div>
                  ))}
                </div>
              </details>
            </section>
          ) : null}
        </>
      ) : null}

      {!plan && !running && !error ? (
        <section className="card card-pad">
          <div className="rounded-xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
            <ChefHat className="mx-auto size-8 text-emerald-300/70" />
            <p className="mt-3 text-sm font-semibold text-slate-200">No meal plan yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Set your goals, budget and allergies above, then click “Generate with crew”.
            </p>
            <div className="mt-4 flex items-center justify-center gap-4 text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><ChefHat className="size-3.5" /> Chef drafts</span>
              <span className="flex items-center gap-1"><ShieldCheck className="size-3.5" /> Critics review</span>
              <span className="flex items-center gap-1"><CheckCircle2 className="size-3.5" /> You approve</span>
            </div>
          </div>
        </section>
      ) : null}

      {running ? (
        <div className="fixed bottom-5 left-1/2 z-20 -translate-x-1/2 rounded-full border border-emerald-400/30 bg-slate-900/95 px-4 py-2 text-xs font-semibold text-emerald-200 shadow-xl backdrop-blur">
          <Loader2 className="mr-2 inline size-3.5 animate-spin" /> Crew working — round {Math.max(1, rounds)}
        </div>
      ) : null}

      {plan ? (
        <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-[11px] text-slate-500">
          <span>Plan saved {new Date(plan.createdAt).toLocaleString()}</span>
          <button type="button" className="inline-flex items-center gap-1 font-semibold text-slate-400 hover:text-slate-200" onClick={() => router.refresh()}>
            <RefreshCw className="size-3" /> Refresh
          </button>
        </div>
      ) : null}
    </div>
  );
}
