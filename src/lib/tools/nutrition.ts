import type {
  Constraints,
  CriticReport,
  DayName,
  DayNutrition,
  DraftPlan,
  Food,
  NutritionSummary,
  PlanDay,
  PlanMeal,
} from "@/lib/types";
import { getFoodFrom, groceryList, ingredientCost } from "./prices";

export type MealMacros = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  costUsd: number;
};

export function mealMacros(meal: PlanMeal, foods: Food[] | Map<string, Food>): MealMacros {
  return meal.ingredients.reduce<MealMacros>(
    (total, ingredient) => {
      const food = getFoodFrom(foods, ingredient.foodId);
      if (!food) return total;
      const factor = ingredient.grams / 100;
      return {
        kcal: total.kcal + food.kcal * factor,
        protein: total.protein + food.protein * factor,
        carbs: total.carbs + food.carbs * factor,
        fat: total.fat + food.fat * factor,
        costUsd: total.costUsd + ingredientCost(food, ingredient.grams),
      };
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0, costUsd: 0 },
  );
}

export function dayMacros(day: PlanDay, foods: Food[] | Map<string, Food>): MealMacros {
  return day.meals.reduce<MealMacros>(
    (total, meal) => {
      const macros = mealMacros(meal, foods);
      return {
        kcal: total.kcal + macros.kcal,
        protein: total.protein + macros.protein,
        carbs: total.carbs + macros.carbs,
        fat: total.fat + macros.fat,
        costUsd: total.costUsd + macros.costUsd,
      };
    },
    { kcal: 0, protein: 0, carbs: 0, fat: 0, costUsd: 0 },
  );
}

export function dayNutrition(day: PlanDay, foods: Food[] | Map<string, Food>, constraints: Constraints): DayNutrition {
  const macros = dayMacros(day, foods);
  return {
    day: day.day,
    kcal: Math.round(macros.kcal),
    protein: Math.round(macros.protein),
    carbs: Math.round(macros.carbs),
    fat: Math.round(macros.fat),
    costUsd: Math.round(macros.costUsd * 100) / 100,
    calorieGapPct: Math.round(((macros.kcal - constraints.calorieTarget) / constraints.calorieTarget) * 1000) / 10,
    proteinGapPct: Math.round(((macros.protein - constraints.proteinTarget) / constraints.proteinTarget) * 1000) / 10,
  };
}

export function nutritionSummary(
  plan: DraftPlan,
  foods: Food[] | Map<string, Food>,
  constraints: Constraints,
): NutritionSummary {
  const days = plan.days.map((day) => dayNutrition(day, foods, constraints));
  const grocery = groceryList(plan, foods);
  const totalCostUsd = Math.round(grocery.reduce((sum, item) => sum + item.costUsd, 0) * 100) / 100;
  return {
    days,
    avgKcal: days.length ? Math.round(days.reduce((sum, day) => sum + day.kcal, 0) / days.length) : 0,
    avgProtein: days.length ? Math.round(days.reduce((sum, day) => sum + day.protein, 0) / days.length) : 0,
    avgCostPerDay: days.length ? Math.round((totalCostUsd / days.length) * 100) / 100 : 0,
    totalCostUsd,
    grocery,
  };
}

export function nutritionCritic(
  plan: DraftPlan,
  constraints: Constraints,
  foods: Food[] | Map<string, Food>,
): CriticReport {
  const issues = [] as CriticReport["issues"];
  const low = constraints.calorieTarget * 0.9;
  const high = constraints.calorieTarget * 1.1;
  const proteinFloor = constraints.proteinTarget * 0.9;

  if (plan.days.length !== 7) {
    issues.push({
      code: "wrong_day_count",
      severity: "fail",
      message: `Plan has ${plan.days.length} days; exactly 7 are required.`,
    });
  }

  for (const day of plan.days) {
    if (day.meals.length === 0 || day.meals.some((meal) => meal.ingredients.length === 0)) {
      issues.push({
        code: "missing_meal",
        severity: "fail",
        day: day.day as DayName,
        message: `${day.day} has a meal with no ingredients.`,
      });
      continue;
    }
    const macros = dayMacros(day, foods);
    if (macros.kcal < low) {
      issues.push({
        code: "calories_low",
        severity: "fail",
        day: day.day as DayName,
        message: `${day.day} is ${Math.round(low - macros.kcal)} kcal under the target range (${Math.round(macros.kcal)} vs ${constraints.calorieTarget}).`,
      });
    } else if (macros.kcal > high) {
      issues.push({
        code: "calories_high",
        severity: "fail",
        day: day.day as DayName,
        message: `${day.day} is ${Math.round(macros.kcal - high)} kcal over the target range (${Math.round(macros.kcal)} vs ${constraints.calorieTarget}).`,
      });
    }
    if (macros.protein < proteinFloor) {
      issues.push({
        code: "protein_low",
        severity: "fail",
        day: day.day as DayName,
        message: `${day.day} has ${Math.round(macros.protein)} g protein; at least ${Math.round(proteinFloor)} g is needed for a ${constraints.proteinTarget} g target.`,
      });
    }
  }

  const summary = nutritionSummary(plan, foods, constraints);
  const pass = !issues.some((issue) => issue.severity === "fail");
  return {
    critic: "nutrition",
    pass,
    summary: `Average ${summary.avgKcal} kcal (target ${constraints.calorieTarget}) and ${summary.avgProtein} g protein (target ${constraints.proteinTarget} g).`,
    issues,
  };
}
