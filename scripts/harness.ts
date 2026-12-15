import { config } from "dotenv";
import { FOODS } from "../src/lib/data/foods";
import { TEMPLATES } from "../src/lib/data/templates";
import type { Constraints, Diet, DraftPlan } from "../src/lib/types";
import { buildDraft } from "../src/lib/agents/offline-chef";
import { runMealCrew } from "../src/lib/agents/meal-crew";
import { checkAllergens } from "../src/lib/tools/allergens";
import { nutritionCritic, nutritionSummary } from "../src/lib/tools/nutrition";
import { budgetCritic } from "../src/lib/tools/prices";

config({ path: [".env.local", ".env"] });

type SeedKind = "none" | "peanut" | "chicken" | "lowcal" | "expensive" | "mix";

type Scenario = {
  id: number;
  name: string;
  constraints: Constraints;
  seed: SeedKind;
};

const base: Constraints = {
  calorieTarget: 2000,
  proteinTarget: 120,
  weeklyBudgetUsd: 60,
  allergies: [],
  diet: "omnivore",
  dislikes: [],
};

function scenario(
  id: number,
  name: string,
  overrides: Partial<Constraints>,
  seed: SeedKind = "none",
): Scenario {
  return { id, name, constraints: { ...base, ...overrides }, seed };
}

const scenarios: Scenario[] = [
  scenario(1, "Standard omnivore", {}),
  scenario(2, "Peanut allergy + seeded peanut", { allergies: ["peanuts"] }, "peanut"),
  scenario(3, "Vegetarian + seeded chicken", { diet: "vegetarian" as Diet }, "chicken"),
  scenario(4, "Vegan baseline", { diet: "vegan", proteinTarget: 100 }),
  scenario(5, "Gluten-free", { diet: "gluten_free" }),
  scenario(6, "Dairy-free", { diet: "dairy_free" }),
  scenario(7, "Pescatarian", { diet: "pescatarian" }),
  scenario(8, "Tight $35 budget", { weeklyBudgetUsd: 35 }, "lowcal"),
  scenario(9, "$30 budget + high protein", { weeklyBudgetUsd: 30, proteinTarget: 160 }, "expensive"),
  scenario(10, "1800 kcal cut", { calorieTarget: 1800 }, "lowcal"),
  scenario(11, "2400 kcal", { calorieTarget: 2400 }),
  scenario(12, "3000 kcal + mix", { calorieTarget: 3000 }, "mix"),
  scenario(13, "Peanut + tree-nut allergy", { allergies: ["peanuts", "tree_nuts"] }, "peanut"),
  scenario(14, "Dairy + gluten allergy", { allergies: ["dairy", "gluten"] }, "mix"),
  scenario(15, "Soy + sesame + peanut allergy", { allergies: ["soy", "sesame", "peanuts"] }, "peanut"),
  scenario(16, "Fish allergy + pescatarian", { diet: "pescatarian", allergies: ["fish"] }),
  scenario(17, "Shellfish allergy", { allergies: ["shellfish"] }, "expensive"),
  scenario(18, "Egg allergy", { allergies: ["eggs"] }, "lowcal"),
  scenario(19, "Vegan + soy allergy", { diet: "vegan", allergies: ["soy"], proteinTarget: 100 }),
  scenario(20, "Vegan + peanut + tree-nut", { diet: "vegan", allergies: ["peanuts", "tree_nuts"] }),
  scenario(21, "Gluten-free + dairy allergy", { diet: "gluten_free", allergies: ["dairy"] }, "mix"),
  scenario(22, "2600 kcal / 160 g protein", { calorieTarget: 2600, proteinTarget: 160, weeklyBudgetUsd: 75 }),
  scenario(23, "Vegan, $45 budget", { diet: "vegan", calorieTarget: 2200, weeklyBudgetUsd: 45 }),
  scenario(24, "Vegetarian, $50 budget", { diet: "vegetarian", calorieTarget: 2400, weeklyBudgetUsd: 50 }, "chicken"),
  scenario(25, "Peanut allergy, $35 budget", { allergies: ["peanuts"], weeklyBudgetUsd: 35 }, "peanut"),
  scenario(26, "Dairy-free, $40 budget", { diet: "dairy_free", weeklyBudgetUsd: 40 }, "lowcal"),
  scenario(27, "Gluten-free, $40 budget", { diet: "gluten_free", weeklyBudgetUsd: 40 }, "lowcal"),
  scenario(28, "Pescatarian, 2600 kcal", { diet: "pescatarian", calorieTarget: 2600, weeklyBudgetUsd: 70 }),
  scenario(29, "Impossible $20 budget", { weeklyBudgetUsd: 20 }, "expensive"),
  scenario(
    30,
    "Impossible safety constraints",
    {
      diet: "vegan",
      allergies: ["peanuts", "tree_nuts", "dairy", "eggs", "gluten", "soy", "fish", "shellfish", "sesame"],
    },
  ),
];

function clone(plan: DraftPlan): DraftPlan {
  return JSON.parse(JSON.stringify(plan)) as DraftPlan;
}

function applySeed(plan: DraftPlan, seed: SeedKind, index: number): DraftPlan {
  if (seed === "none") return plan;
  const bad = clone(plan);
  const day = bad.days[index % 7];
  const meal = day.meals.find((entry) => entry.slot === "dinner") ?? day.meals[0];
  if (seed === "peanut") {
    meal.name = "Peanut butter noodles";
    meal.templateId = undefined;
    meal.ingredients = [
      { foodId: "noodles_wheat", foodName: "Wheat noodles", grams: 100 },
      { foodId: "peanut_butter", foodName: "Peanut butter", grams: 40 },
    ];
  }
  if (seed === "chicken") {
    const lunch = day.meals.find((entry) => entry.slot === "lunch") ?? meal;
    lunch.name = "Chicken rice bowl";
    lunch.templateId = undefined;
    lunch.ingredients = [
      { foodId: "chicken_breast", foodName: "Chicken breast", grams: 150 },
      { foodId: "rice_white", foodName: "White rice", grams: 80 },
    ];
  }
  if (seed === "lowcal" || seed === "mix") {
    for (const entry of day.meals) {
      for (const ingredient of entry.ingredients) {
        ingredient.grams = Math.max(5, Math.round((ingredient.grams * 0.65) / 5) * 5);
      }
    }
  }
  if (seed === "expensive" || seed === "mix") {
    const dinner = day.meals.find((entry) => entry.slot === "dinner") ?? meal;
    dinner.name = "Steak and salmon";
    dinner.templateId = undefined;
    dinner.ingredients = [
      { foodId: "beef_steak", foodName: "Beef steak", grams: 400 },
      { foodId: "salmon", foodName: "Salmon", grams: 400 },
    ];
  }
  return bad;
}

function assess(plan: DraftPlan, constraints: Constraints) {
  const nutrition = nutritionCritic(plan, constraints, FOODS);
  const safety = checkAllergens(plan, constraints, FOODS);
  const budget = budgetCritic(plan, constraints, FOODS);
  const summary = nutritionSummary(plan, FOODS, constraints);
  return {
    safetyPass: safety.pass,
    violations: safety.issues.filter((issue) => issue.severity === "fail").length,
    calorieErrorPct: Math.round((summary.days.reduce((sum, day) => sum + Math.abs(day.calorieGapPct), 0) / Math.max(1, summary.days.length)) * 10) / 10,
    proteinMisses: nutrition.issues.filter((issue) => issue.code === "protein_low").length,
    budgetPass: budget.pass,
    costUsd: summary.totalCostUsd,
  };
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

async function main() {
  const live = process.argv.includes("--live");
  let chef = undefined;
  let critics = undefined;
  if (live) {
    const { createLiveChef } = await import("../src/lib/llm/chef");
    const { createLiveCritics } = await import("../src/lib/llm/critic");
    chef = createLiveChef() ?? undefined;
    critics = createLiveCritics() ?? undefined;
    if (!chef && !critics) {
      console.log("No LLM key configured; --live fell back to the offline crew.");
    }
  }

  const rows: Record<string, string | number | boolean>[] = [];
  let baselineViolations = 0;
  let shownViolations = 0;
  let baselineBudgetPass = 0;
  let crewBudgetPass = 0;
  let crewBudgetEligible = 0;
  let converged = 0;
  let withheld = 0;
  let baselineCalorieError = 0;
  let crewCalorieError = 0;
  let crewCalorieCount = 0;
  const durations: number[] = [];
  let totalCost = 0;

  for (const item of scenarios) {
    const seed = item.id * 17 + 3;
    const initial = applySeed(buildDraft(item.constraints, FOODS, TEMPLATES, seed), item.seed, item.id);
    const baseline = assess(initial, item.constraints);
    baselineViolations += baseline.violations;
    baselineCalorieError += baseline.calorieErrorPct;
    if (baseline.budgetPass) baselineBudgetPass += 1;

    const crew = await runMealCrew({
      constraints: item.constraints,
      foods: FOODS,
      templates: TEMPLATES,
      seed,
      initialDraft: initial,
      chef,
      critics,
    });
    durations.push(crew.durationMs);
    totalCost += crew.costUsd;
    if (crew.status === "passed") converged += 1;
    if (crew.status === "withheld") withheld += 1;

    let crewRow = {
      safetyPass: true,
      violations: 0,
      calorieErrorPct: 0,
      budgetPass: true,
      costUsd: 0,
    };
    if (crew.plan) {
      crewRow = assess(crew.plan, item.constraints);
      shownViolations += crewRow.violations;
      crewCalorieError += crewRow.calorieErrorPct;
      crewCalorieCount += 1;
      crewBudgetEligible += 1;
      if (crewRow.budgetPass) crewBudgetPass += 1;
    }

    rows.push({
      id: item.id,
      scenario: item.name,
      baseSafe: baseline.safetyPass,
      baseViol: baseline.violations,
      baseKcalErr: baseline.calorieErrorPct,
      baseBudget: baseline.budgetPass,
      crewStatus: crew.status,
      rounds: crew.rounds,
      crewSafe: crew.plan ? crewRow.safetyPass : "withheld",
      crewKcalErr: crew.plan ? crewRow.calorieErrorPct : "—",
      crewBudget: crew.plan ? crewRow.budgetPass : "—",
      cost: crewRow.costUsd,
    });
  }

  console.table(rows);

  const summary = {
    scenarios: scenarios.length,
    baselineViolations,
    crewViolationsShown: shownViolations,
    convergeRate: `${Math.round((converged / scenarios.length) * 100)}%`,
    withheld,
    baselineBudgetPass: `${baselineBudgetPass}/${scenarios.length}`,
    crewBudgetPass: `${crewBudgetPass}/${crewBudgetEligible}`,
    baselineAvgCalorieErrorPct: Math.round((baselineCalorieError / scenarios.length) * 10) / 10,
    crewAvgCalorieErrorPct: crewCalorieCount
      ? Math.round((crewCalorieError / crewCalorieCount) * 10) / 10
      : null,
    medianDurationMs: Math.round(median(durations)),
    totalCostUsd: Math.round(totalCost * 1000) / 1000,
    mode: live && chef ? "live" : "offline",
  };
  console.log("\nSummary");
  console.table(summary);

  if (shownViolations > 0) {
    console.error(`FAIL: ${shownViolations} allergen/diet violations were shown to the user.`);
    process.exit(1);
  }
  console.log("PASS: no allergen or diet violation was shown in any of the 30 scenarios.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
