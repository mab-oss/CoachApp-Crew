import type {
  CriticAdapter,
  CriticInput,
  CriticKind,
  CriticResponse,
} from "@/lib/agents/critic";
import type { CriticIssue, CriticReport } from "@/lib/types";
import { ALLERGEN_LABELS, DIET_LABELS } from "@/lib/types";
import { llmCriticSchema } from "@/lib/validation";
import { generateJson, isLiveAvailable } from "./provider";

const KIND_LABEL: Record<CriticKind, string> = {
  nutrition: "Nutrition",
  safety: "Safety",
  budget: "Budget",
};

const SYSTEM: Record<CriticKind, string> = {
  nutrition: `You are the Nutrition Critic in CoachApp Crew. You review a 7-day meal plan for calorie and protein targets.
Use ONLY the computed facts supplied; never invent numbers or recompute macros. The deterministic rule check is authoritative.
Flag real problems as "fail" and minor concerns as "warning". Keep issues concise and actionable.
Return valid JSON only. No markdown fences, no commentary.`,
  safety: `You are the Safety Critic in CoachApp Crew. You review a 7-day meal plan for allergens, diet violations and dislikes.
Use ONLY the computed facts and the deterministic rule check supplied; never certify safety yourself.
Your findings are advisory and will be recorded as warnings. Flag anything concerning as "warning".
Return valid JSON only. No markdown fences, no commentary.`,
  budget: `You are the Budget Critic in CoachApp Crew. You review a 7-day meal plan against the weekly grocery budget.
Use ONLY the computed cost facts supplied; never invent prices. Flag real overspend as "fail" and near-budget concerns as "warning".
Return valid JSON only. No markdown fences, no commentary.`,
};

function constraintsBlock(input: CriticInput): string {
  const { constraints } = input;
  return [
    `Calorie target: ${constraints.calorieTarget} kcal/day`,
    `Protein target: ${constraints.proteinTarget} g/day`,
    `Weekly grocery budget: $${constraints.weeklyBudgetUsd.toFixed(2)}`,
    `Diet: ${DIET_LABELS[constraints.diet]}`,
    `Allergies: ${constraints.allergies.length ? constraints.allergies.map((a) => ALLERGEN_LABELS[a]).join(", ") : "none"}`,
    `Dislikes: ${constraints.dislikes.length ? constraints.dislikes.join(", ") : "none"}`,
    constraints.notes ? `Extra notes: ${constraints.notes}` : "Extra notes: none",
  ].join("\n");
}

function foodsUsedBlock(input: CriticInput): string {
  const used = new Set<string>();
  for (const day of input.plan.days) {
    for (const meal of day.meals) {
      for (const ingredient of meal.ingredients) used.add(ingredient.foodId);
    }
  }
  const lines = input.foods
    .filter((food) => used.has(food.id))
    .map(
      (food) =>
        `${food.id} | ${food.name} | allergens: ${food.allergens.length ? food.allergens.map((a) => ALLERGEN_LABELS[a]).join(", ") : "none"}`,
    );
  return lines.length ? lines.join("\n") : "none";
}

function factsBlock(input: CriticInput): string {
  const { nutrition, deterministic } = input.facts;
  const ruleIssues = deterministic.issues.length
    ? deterministic.issues.map((issue) => `[${issue.severity}] ${issue.message}`).join("; ")
    : "none";
  const perDay = nutrition.days
    .map(
      (day) =>
        `${day.day} ${day.kcal} kcal / ${day.protein} g protein / $${day.costUsd.toFixed(2)} (kcal ${day.calorieGapPct}%, protein ${day.proteinGapPct}%)`,
    )
    .join(" | ");
  return [
    `Deterministic rule check (authoritative): ${deterministic.pass ? "PASS" : "FAIL"}.`,
    `Rule issues: ${ruleIssues}`,
    `Average kcal/day: ${nutrition.avgKcal} (target ${input.constraints.calorieTarget})`,
    `Average protein/day: ${nutrition.avgProtein} g (target ${input.constraints.proteinTarget} g)`,
    `Estimated weekly cost: $${nutrition.totalCostUsd.toFixed(2)} (budget $${input.constraints.weeklyBudgetUsd.toFixed(2)})`,
    `Per day: ${perDay}`,
  ].join("\n");
}

function parseJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("LLM critic returned no JSON object");
  }
  return JSON.parse(text.slice(start, end + 1));
}

export function createLiveCritics(): CriticAdapter | null {
  if (!isLiveAvailable()) return null;

  return {
    name: "live-critics",
    usedOffline: false,
    async review(input: CriticInput): Promise<CriticResponse> {
      const prompt = `Review this 7-day meal plan as the ${KIND_LABEL[input.kind]} critic.

Constraints:
${constraintsBlock(input)}

Plan (JSON):
${JSON.stringify(input.plan)}

Foods used (allergen tags):
${foodsUsedBlock(input)}

Computed facts (trust these; do not recompute):
${factsBlock(input)}

Return ONLY a JSON object:
{"pass": boolean, "summary": string, "issues": [{"code": string, "severity": "fail" | "warning", "message": string, "day"?: "Mon", "slot"?: "breakfast", "foodId"?: string}]}`;

      const response = await generateJson({
        system: SYSTEM[input.kind],
        prompt,
        role: "critic",
        maxTokens: 700,
        temperature: 0.1,
      });

      const parsed = llmCriticSchema.parse(parseJsonObject(response.text));
      const issues: CriticIssue[] = parsed.issues.map((issue) => ({
        code: issue.code,
        severity: input.kind === "safety" ? "warning" : issue.severity,
        message: issue.message,
        day: issue.day,
        slot: issue.slot,
        foodId: issue.foodId,
      }));
      const report: CriticReport = {
        critic: input.kind,
        pass: input.kind === "safety" ? true : parsed.pass,
        summary: parsed.summary,
        issues,
      };

      return {
        report,
        provider: response.provider,
        model: response.model,
        usage: response.usage,
      };
    },
  };
}
