import type {
  Constraints,
  CriticIssue,
  CriticReport,
  DraftPlan,
  Food,
  MealSlot,
  MealTemplate,
  PlanDay,
  PlanMeal,
} from "@/lib/types";
import { DAYS as DAY_NAMES, MEAL_SLOTS } from "@/lib/types";
import { isFoodAllowed } from "@/lib/tools/allergens";
import { getFoodFrom } from "@/lib/tools/prices";
import { dayMacros, mealMacros } from "@/lib/tools/nutrition";

const SLOT_SHARE: Record<MealSlot, number> = {
  breakfast: 0.24,
  lunch: 0.31,
  dinner: 0.35,
  snack: 0.1,
};

function hash(input: string): number {
  let value = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    value ^= input.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return Math.abs(value);
}

function templateCost(template: MealTemplate, foods: Food[] | Map<string, Food>): number {
  return template.ingredients.reduce((sum, ingredient) => {
    const food = getFoodFrom(foods, ingredient.foodId);
    return sum + (food ? (food.pricePer100g * ingredient.grams) / 100 : 0);
  }, 0);
}

function templateCostPerKcal(template: MealTemplate, foods: Food[] | Map<string, Food>): number {
  return template.baseKcal > 0 ? templateCost(template, foods) / template.baseKcal : 999;
}

export function isTemplateAllowed(
  template: MealTemplate,
  constraints: Constraints,
  foods: Food[] | Map<string, Food>,
): boolean {
  return template.ingredients.every((ingredient) => {
    const food = getFoodFrom(foods, ingredient.foodId);
    return food ? isFoodAllowed(food, constraints) : false;
  });
}

function isDisliked(template: MealTemplate, constraints: Constraints): boolean {
  const dislikes = constraints.dislikes.map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!dislikes.length) return false;
  return template.ingredients.some((ingredient) =>
    dislikes.some((dislike) => ingredient.foodName.toLowerCase().includes(dislike)),
  );
}

export function candidatesForSlot(
  slot: MealSlot,
  constraints: Constraints,
  foods: Food[] | Map<string, Food>,
  templates: MealTemplate[],
  opts: { allowUnsafe?: boolean } = {},
): MealTemplate[] {
  let candidates = templates.filter((template) => template.slot === slot);
  if (!opts.allowUnsafe) {
    candidates = candidates.filter((template) => isTemplateAllowed(template, constraints, foods));
  }
  const withoutDislikes = candidates.filter((template) => !isDisliked(template, constraints));
  return withoutDislikes.length ? withoutDislikes : candidates;
}

function scaleTemplate(
  template: MealTemplate,
  targetKcal: number,
): PlanMeal {
  const factor = Math.min(3, Math.max(0.55, template.baseKcal > 0 ? targetKcal / template.baseKcal : 1));
  const ingredients = template.ingredients.map((ingredient) => ({
    ...ingredient,
    grams: Math.max(5, Math.round((ingredient.grams * factor) / 5) * 5),
  }));
  return {
    slot: template.slot,
    templateId: template.id,
    name: template.name,
    ingredients,
  };
}

function pickTemplate(
  candidates: MealTemplate[],
  key: string,
  foods: Food[] | Map<string, Food>,
  mode: "cheap" | "protein" | "variety",
): MealTemplate | undefined {
  if (!candidates.length) return undefined;
  const ranked = [...candidates].sort((a, b) => {
    if (mode === "protein") {
      return b.baseProtein / Math.max(1, b.baseKcal) - a.baseProtein / Math.max(1, a.baseKcal);
    }
    if (mode === "cheap") {
      return templateCostPerKcal(a, foods) - templateCostPerKcal(b, foods);
    }
    return hash(a.id + key) - hash(b.id + key);
  });
  const poolSize = mode === "variety" ? ranked.length : Math.min(5, ranked.length);
  const index = mode === "variety" ? hash(key) % poolSize : 0;
  return ranked[index];
}

export function buildDraft(
  constraints: Constraints,
  foods: Food[] | Map<string, Food>,
  templates: MealTemplate[],
  seed = 1,
): DraftPlan {
  const days: PlanDay[] = [];
  let slotIndex = 0;
  for (const day of DAY_NAMES) {
    const meals: PlanMeal[] = [];
    for (const slot of MEAL_SLOTS) {
      const target = constraints.calorieTarget * SLOT_SHARE[slot];
      let candidates = candidatesForSlot(slot, constraints, foods, templates);
      if (!candidates.length) {
        candidates = candidatesForSlot(slot, constraints, foods, templates, { allowUnsafe: true });
      }
      const template = pickTemplate(candidates, `${seed}-${day}-${slot}-${slotIndex}`, foods, "variety");
      if (template) {
        meals.push(scaleTemplate(template, target));
      }
      slotIndex += 1;
    }
    days.push({ day, meals });
  }
  return { days };
}

function clonePlan(plan: DraftPlan): DraftPlan {
  return {
    days: plan.days.map((day) => ({
      day: day.day,
      meals: day.meals.map((meal) => ({
        ...meal,
        ingredients: meal.ingredients.map((ingredient) => ({ ...ingredient })),
      })),
    })),
  };
}

function replaceMeal(
  day: PlanDay,
  slot: MealSlot,
  constraints: Constraints,
  foods: Food[] | Map<string, Food>,
  templates: MealTemplate[],
  key: string,
  mode: "cheap" | "protein" | "variety" = "variety",
): void {
  const current = day.meals.find((meal) => meal.slot === slot);
  const targetKcal = current
    ? mealMacros(current, foods).kcal
    : constraints.calorieTarget * SLOT_SHARE[slot];
  let candidates = candidatesForSlot(slot, constraints, foods, templates).filter(
    (template) => template.id !== current?.templateId,
  );
  if (!candidates.length) {
    candidates = candidatesForSlot(slot, constraints, foods, templates);
  }
  const template = pickTemplate(candidates, key, foods, mode);
  if (!template) return;
  const replacement = scaleTemplate(template, Math.max(100, targetKcal));
  if (current) {
    const index = day.meals.indexOf(current);
    day.meals[index] = replacement;
  } else {
    day.meals.push(replacement);
  }
}

function scaleDay(day: PlanDay, factor: number): void {
  for (const meal of day.meals) {
    for (const ingredient of meal.ingredients) {
      ingredient.grams = Math.max(5, Math.round((ingredient.grams * factor) / 5) * 5);
    }
  }
}

function failingSlots(issues: CriticIssue[]): Map<string, Set<MealSlot>> {
  const map = new Map<string, Set<MealSlot>>();
  for (const issue of issues) {
    if (issue.severity !== "fail" || !issue.day) continue;
    const slots = map.get(issue.day) ?? new Set<MealSlot>();
    if (issue.slot) slots.add(issue.slot);
    map.set(issue.day, slots);
  }
  return map;
}

export function reviseDraft(
  current: DraftPlan,
  constraints: Constraints,
  foods: Food[] | Map<string, Food>,
  templates: MealTemplate[],
  reports: CriticReport[],
  round: number,
  seed = 1,
): DraftPlan {
  const plan = clonePlan(current);
  const safety = reports.find((report) => report.critic === "safety");
  const nutrition = reports.find((report) => report.critic === "nutrition");
  const budget = reports.find((report) => report.critic === "budget");

  if (safety && !safety.pass) {
    const slots = failingSlots(safety.issues);
    for (const [dayName, mealSlots] of slots) {
      const day = plan.days.find((entry) => entry.day === dayName);
      if (!day) continue;
      const targetSlots = mealSlots.size ? [...mealSlots] : day.meals.map((meal) => meal.slot);
      for (const slot of targetSlots) {
        replaceMeal(day, slot, constraints, foods, templates, `safety-${seed}-${round}-${dayName}-${slot}`, "variety");
      }
    }
  }

  if (nutrition && !nutrition.pass) {
    const byDay = new Map<string, CriticIssue[]>();
    for (const issue of nutrition.issues.filter((entry) => entry.severity === "fail" && entry.day)) {
      const list = byDay.get(issue.day as string) ?? [];
      list.push(issue);
      byDay.set(issue.day as string, list);
    }
    for (const [dayName, issues] of byDay) {
      const day = plan.days.find((entry) => entry.day === dayName);
      if (!day) continue;
      const macros = dayMacros(day, foods);
      const hasLowCalories = issues.some((issue) => issue.code === "calories_low");
      const hasHighCalories = issues.some((issue) => issue.code === "calories_high");
      const hasLowProtein = issues.some((issue) => issue.code === "protein_low");

      if (hasLowCalories) {
        const factor = Math.min(1.45, constraints.calorieTarget / Math.max(1, macros.kcal));
        scaleDay(day, Math.max(1.02, factor));
      } else if (hasHighCalories) {
        const factor = Math.max(0.72, constraints.calorieTarget / Math.max(1, macros.kcal));
        scaleDay(day, Math.min(0.98, factor));
      }

      if (hasLowProtein) {
        const afterScale = dayMacros(day, foods);
        const sorted = [...day.meals].sort(
          (a, b) =>
            mealMacros(a, foods).protein / Math.max(1, mealMacros(a, foods).kcal) -
            mealMacros(b, foods).protein / Math.max(1, mealMacros(b, foods).kcal),
        );
        const weakest = sorted[0];
        if (weakest && afterScale.protein < constraints.proteinTarget * 0.9) {
          replaceMeal(
            day,
            weakest.slot,
            constraints,
            foods,
            templates,
            `protein-${seed}-${round}-${dayName}-${weakest.slot}`,
            "protein",
          );
        }
      }
    }
  }

  if (budget && !budget.pass) {
    const weekCost = plan.days.reduce((sum, day) => {
      return (
        sum +
        day.meals.reduce((mealSum, meal) => {
          return mealSum + mealMacros(meal, foods).costUsd;
        }, 0)
      );
    }, 0);
    const target = Math.min(0.95, constraints.weeklyBudgetUsd / Math.max(0.01, weekCost));
    for (const day of plan.days) {
      const mealsByCost = [...day.meals].sort(
        (a, b) => mealMacros(b, foods).costUsd - mealMacros(a, foods).costUsd,
      );
      if (mealsByCost[0]) {
        replaceMeal(
          day,
          mealsByCost[0].slot,
          constraints,
          foods,
          templates,
          `budget-${seed}-${round}-${day.day}-${mealsByCost[0].slot}`,
          "cheap",
        );
      }
      if (weekCost > constraints.weeklyBudgetUsd * 1.15) {
        scaleDay(day, Math.max(0.85, target));
      }
    }
  }

  if (!plan.days.length) {
    return buildDraft(constraints, foods, templates, seed + round);
  }
  return plan;
}

export function planSignature(plan: DraftPlan): string {
  return plan.days
    .map((day) => day.meals.map((meal) => `${meal.templateId ?? meal.name}:${meal.ingredients.map((i) => i.grams).join(",")}`).join("|"))
    .join("||");
}
