import type {
  AgentName,
  Constraints,
  CriticIssue,
  CriticReport,
  DraftPlan,
  Food,
  MealRunResult,
  MealTemplate,
  TraceEvent,
} from "@/lib/types";
import { DAYS } from "@/lib/types";
import { checkAllergens } from "@/lib/tools/allergens";
import { nutritionCritic, nutritionSummary } from "@/lib/tools/nutrition";
import { budgetCritic } from "@/lib/tools/prices";
import type { ChefAdapter, ChefDraftInput, ChefReviseInput } from "./chef";
import type { CriticAdapter, CriticKind } from "./critic";
import { buildDraft, planSignature, reviseDraft } from "./offline-chef";

export const MAX_ROUNDS = 3;

function envPositiveNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export const MAX_DURATION_MS = envPositiveNumber("MEAL_MAX_DURATION_MS", 45_000);
export const MAX_COST_USD = envPositiveNumber("MEAL_MAX_COST_USD", 0.15);

export type MealCrewOptions = {
  constraints: Constraints;
  foods: Food[];
  templates: MealTemplate[];
  chef?: ChefAdapter;
  critics?: CriticAdapter;
  seed?: number;
  initialDraft?: DraftPlan;
  maxRounds?: number;
  maxDurationMs?: number;
  maxCostUsd?: number;
  emit?: (event: TraceEvent) => void;
};

export function createOfflineChef(): ChefAdapter {
  return {
    name: "offline",
    usedOffline: true,
    async draft(input: ChefDraftInput) {
      return {
        plan: buildDraft(input.constraints, input.foods, input.templates, input.seed),
        provider: "offline",
        model: "template-chef",
        usage: { tokensIn: 0, tokensOut: 0, costUsd: 0 },
      };
    },
    async revise(input: ChefReviseInput) {
      return {
        plan: reviseDraft(
          input.currentPlan,
          input.constraints,
          input.foods,
          input.templates,
          input.reports,
          input.round,
          input.seed,
        ),
        provider: "offline",
        model: "template-chef",
        usage: { tokensIn: 0, tokensOut: 0, costUsd: 0 },
      };
    },
  };
}

function summarizeReports(reports: CriticReport[]): string {
  return reports
    .map((report) => `${report.critic}: ${report.pass ? "pass" : `${report.issues.filter((i) => i.severity === "fail").length} issue(s)`}`)
    .join(" · ");
}

function failingIssues(reports: CriticReport[]): CriticIssue[] {
  return reports.flatMap((report) => report.issues.filter((issue) => issue.severity === "fail"));
}

function criticAgentName(kind: CriticKind): AgentName {
  return kind === "nutrition" ? "Nutrition" : kind === "safety" ? "Safety" : "Budget";
}

function dedupeIssues(issues: CriticIssue[]): CriticIssue[] {
  const seen = new Set<string>();
  const result: CriticIssue[] = [];
  for (const issue of issues) {
    const key = `${issue.code}|${issue.severity}|${issue.message}|${issue.day ?? ""}|${issue.slot ?? ""}|${issue.foodId ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(issue);
  }
  return result;
}

function mergeReports(deterministic: CriticReport, live: CriticReport, kind: CriticKind): CriticReport {
  const summary = live.summary && live.summary !== deterministic.summary
    ? `${deterministic.summary} ${live.summary}`
    : deterministic.summary;
  if (kind === "safety") {
    return {
      critic: "safety",
      pass: deterministic.pass,
      summary,
      issues: dedupeIssues([
        ...deterministic.issues,
        ...live.issues.map((issue) => ({ ...issue, severity: "warning" as const })),
      ]),
    };
  }
  return {
    critic: kind,
    pass: deterministic.pass && live.pass,
    summary,
    issues: dedupeIssues([...deterministic.issues, ...live.issues]),
  };
}


function describeRevision(before: DraftPlan, after: DraftPlan): string {
  if (planSignature(before) === planSignature(after)) {
    return "no further safe change was possible with the current constraints";
  }
  const changed: string[] = [];
  for (const day of after.days) {
    const oldDay = before.days.find((entry) => entry.day === day.day);
    for (const meal of day.meals) {
      const oldMeal = oldDay?.meals.find((entry) => entry.slot === meal.slot);
      if (!oldMeal || oldMeal.templateId !== meal.templateId) {
        changed.push(`${day.day} ${meal.slot} → ${meal.name}`);
      }
    }
    if (oldDay && oldDay.meals.length !== day.meals.length) {
      changed.push(`${day.day} meal count changed`);
    }
  }
  return changed.length ? changed.join("; ") : "meal quantities adjusted";
}

export async function runMealCrew(options: MealCrewOptions): Promise<MealRunResult> {
  const startedAt = Date.now();
  const maxRounds = options.maxRounds ?? MAX_ROUNDS;
  const maxDurationMs = options.maxDurationMs ?? MAX_DURATION_MS;
  const maxCostUsd = options.maxCostUsd ?? MAX_COST_USD;
  const seed = options.seed ?? 1;
  const trace: TraceEvent[] = [];
  const emit = (agent: AgentName, type: TraceEvent["type"], message: string, round: number, data?: unknown) => {
    const event: TraceEvent = { round, agent, type, message, at: new Date().toISOString(), data };
    trace.push(event);
    options.emit?.(event);
  };

  let tokensIn = 0;
  let tokensOut = 0;
  let costUsd = 0;
  let provider = "offline";
  let model = "template-chef";
  let usedOffline = true;
  let chef: ChefAdapter | undefined = options.chef;
  let liveActive = Boolean(chef && !chef.usedOffline);
  const critics: CriticAdapter | undefined = options.critics;
  let criticsActive = Boolean(critics && !critics.usedOffline);
  let resourceSwitched = false;

  const switchToOffline = (round: number, reason: string) => {
    if (resourceSwitched) return;
    resourceSwitched = true;
    liveActive = false;
    criticsActive = false;
    usedOffline = true;
    provider = "offline";
    model = "template-chef";
    chef = createOfflineChef();
    emit("Orchestrator", "info", `${reason} Switching to the offline crew; critics and stopping rules stay the same.`, round);
  };

  emit(
    "Profile",
    "handoff",
    `Constraints: ${options.constraints.calorieTarget} kcal, ${options.constraints.proteinTarget} g protein, $${options.constraints.weeklyBudgetUsd.toFixed(2)}/week, ${options.constraints.diet} diet${options.constraints.allergies.length ? `, allergies: ${options.constraints.allergies.join(", ")}` : ", no allergies"}.`,
    1,
    options.constraints,
  );

  const offlineChef = createOfflineChef();
  let plan: DraftPlan | null = options.initialDraft ?? null;
  let reports: CriticReport[] = [];
  let round = 1;
  let stopReason: MealRunResult["stopReason"] = "round_limit";

  if (plan) {
    emit("Chef", "handoff", "Starting from a supplied draft plan so the critics can review it.", 1);
  } else {
    try {
      const response = await (chef ?? offlineChef).draft({
        constraints: options.constraints,
        foods: options.foods,
        templates: options.templates,
        seed,
        round,
      });
      plan = response.plan;
      provider = response.provider;
      model = response.model;
      usedOffline = (chef ?? offlineChef).usedOffline;
      tokensIn += response.usage.tokensIn;
      tokensOut += response.usage.tokensOut;
      costUsd += response.usage.costUsd;
      emit("Chef", "handoff", `Drafted a 7-day plan: ${plan.days.length} days, ${plan.days.reduce((sum, day) => sum + day.meals.length, 0)} meals.`, 1);
    } catch (error) {
      emit("Chef", "error", `Live Chef failed (${error instanceof Error ? error.message : "unknown error"}). Using offline Chef.`, 1);
      switchToOffline(1, "Live drafting failed.");
      const response = await offlineChef.draft({
        constraints: options.constraints,
        foods: options.foods,
        templates: options.templates,
        seed,
        round,
      });
      plan = response.plan;
      provider = response.provider;
      model = response.model;
      emit("Chef", "handoff", "Offline Chef drafted a 7-day plan from tested meal templates.", 1);
    }
  }

  for (round = 1; round <= maxRounds; round += 1) {
    if (!plan) break;

    const elapsed = Date.now() - startedAt;
    if (liveActive && (elapsed > maxDurationMs || costUsd > maxCostUsd)) {
      switchToOffline(round, `Resource cap hit (${Math.round(elapsed / 1000)}s / $${costUsd.toFixed(3)}).`);
    }

    const planForReview: DraftPlan = plan;
    const deterministicNutrition = nutritionCritic(planForReview, options.constraints, options.foods);
    const deterministicSafety = checkAllergens(planForReview, options.constraints, options.foods);
    const deterministicBudget = budgetCritic(planForReview, options.constraints, options.foods);
    const deterministicReports: CriticReport[] = [deterministicNutrition, deterministicSafety, deterministicBudget];

    let nutrition = deterministicNutrition;
    let safety = deterministicSafety;
    let budget = deterministicBudget;

    if (criticsActive && critics) {
      const liveCritics = critics;
      const facts = nutritionSummary(planForReview, options.foods, options.constraints);
      const kinds: CriticKind[] = ["nutrition", "safety", "budget"];
      const settled = await Promise.allSettled(
        kinds.map((kind, index) =>
          liveCritics.review({
            kind,
            constraints: options.constraints,
            foods: options.foods,
            plan: planForReview,
            facts: { nutrition: facts, deterministic: deterministicReports[index] },
          }),
        ),
      );
      settled.forEach((result, index) => {
        const kind = kinds[index];
        if (result.status === "fulfilled") {
          const { report, provider: criticProvider, model: criticModel, usage } = result.value;
          tokensIn += usage.tokensIn;
          tokensOut += usage.tokensOut;
          costUsd += usage.costUsd;
          const merged = mergeReports(deterministicReports[index], report, kind);
          if (kind === "nutrition") nutrition = merged;
          else if (kind === "safety") safety = merged;
          else budget = merged;
          emit(
            criticAgentName(kind),
            "info",
            `Live ${kind} critic via ${criticProvider}:${criticModel} ${report.pass ? "passed" : "flagged issues"}.`,
            round,
          );
        } else {
          emit(
            criticAgentName(kind),
            "error",
            `Live ${kind} critic failed (${result.reason instanceof Error ? result.reason.message : "unknown error"}). Using the deterministic review.`,
            round,
          );
        }
      });
      if (liveActive && (Date.now() - startedAt > maxDurationMs || costUsd > maxCostUsd)) {
        switchToOffline(round, `Resource cap hit (${Math.round((Date.now() - startedAt) / 1000)}s / $${costUsd.toFixed(3)}).`);
      }
    }

    reports = [nutrition, safety, budget];
    emit("Nutrition", "critique", nutrition.summary, round, nutrition);
    for (const issue of nutrition.issues.filter((entry) => entry.severity === "fail")) {
      emit("Nutrition", "critique", issue.message, round, issue);
    }

    emit("Safety", "critique", safety.summary, round, safety);
    for (const issue of safety.issues.filter((entry) => entry.severity === "fail")) {
      emit("Safety", "critique", issue.message, round, issue);
    }

    emit("Budget", "critique", budget.summary, round, budget);
    for (const issue of budget.issues.filter((entry) => entry.severity === "fail")) {
      emit("Budget", "critique", issue.message, round, issue);
    }

    const failures = failingIssues(reports);
    if (failures.length === 0) {
      stopReason = "pass";
      emit("Orchestrator", "stop", `Round ${round}: all three critics passed. Showing the plan for user approval.`, round, {
        rounds: round,
      });
      break;
    }

    emit("Orchestrator", "info", `Round ${round}: ${failures.length} unresolved issue(s) — ${summarizeReports(reports)}.`, round);

    if (round === maxRounds) {
      if (!safety.pass) {
        stopReason = "safety_blocked";
        emit(
          "Orchestrator",
          "stop",
          "Safety still fails after the round limit. The plan is withheld; relax an allergy or diet constraint to try again.",
          round,
        );
      } else {
        stopReason = "round_limit";
        emit(
          "Orchestrator",
          "stop",
          "Round limit reached. Showing the best plan with every unresolved issue flagged.",
          round,
        );
      }
      break;
    }

    const before = plan;
    const reviseInput: ChefReviseInput = {
      constraints: options.constraints,
      foods: options.foods,
      templates: options.templates,
      seed,
      round,
      currentPlan: plan,
      reports,
    };

    try {
      const response = await (chef ?? offlineChef).revise(reviseInput);
      plan = response.plan;
      provider = response.provider;
      model = response.model;
      usedOffline = (chef ?? offlineChef).usedOffline;
      tokensIn += response.usage.tokensIn;
      tokensOut += response.usage.tokensOut;
      costUsd += response.usage.costUsd;
      emit("Chef", "revision", `Revised the draft: ${describeRevision(before, plan)}`, round);
    } catch (error) {
      emit("Chef", "error", `Revision failed (${error instanceof Error ? error.message : "unknown error"}). Falling back to offline revision.`, round);
      switchToOffline(round, "Live revision failed.");
      const response = await offlineChef.revise(reviseInput);
      plan = response.plan;
      provider = response.provider;
      model = response.model;
      emit("Chef", "revision", `Offline revision: ${describeRevision(before, plan)}`, round);
    }
  }

  const safetyReport = reports.find((report) => report.critic === "safety");
  const withheld = stopReason === "safety_blocked" || !safetyReport?.pass;
  const finalIssues = failingIssues(reports);
  const nutrition = plan && !withheld ? nutritionSummary(plan, options.foods, options.constraints) : null;

  const status: MealRunResult["status"] = withheld
    ? "withheld"
    : stopReason === "pass"
      ? "passed"
      : "flagged";

  return {
    constraints: options.constraints,
    plan: withheld ? null : plan,
    reports,
    rounds: round,
    status,
    stopReason,
    nutrition,
    issues: finalIssues,
    provider,
    model,
    usedOffline,
    durationMs: Date.now() - startedAt,
    costUsd,
    tokensIn,
    tokensOut,
    trace,
  };
}

export function dayLabel(index: number): string {
  return DAYS[index] ?? `Day ${index + 1}`;
}
