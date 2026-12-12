import type { Food, GroceryItem, NutritionSummary, DraftPlan, CriticReport, Constraints, DayNutrition } from "@/lib/types";

export function foodMap(foods: Food[]): Map<string, Food> {
  return new Map(foods.map((food) => [food.id, food]));
}

export function getFoodFrom(foods: Food[] | Map<string, Food>, id: string): Food | undefined {
  return foods instanceof Map ? foods.get(id) : foods.find((food) => food.id === id);
}

export function ingredientCost(food: Food | undefined, grams: number): number {
  if (!food) return 0;
  return (food.pricePer100g * grams) / 100;
}

export function mealCost(food: Food | undefined, grams: number): number {
  return ingredientCost(food, grams);
}

export function groceryList(plan: DraftPlan, foods: Food[] | Map<string, Food>): GroceryItem[] {
  const totals = new Map<string, GroceryItem>();
  for (const day of plan.days) {
    for (const meal of day.meals) {
      for (const ingredient of meal.ingredients) {
        const food = getFoodFrom(foods, ingredient.foodId);
        const existing = totals.get(ingredient.foodId);
        if (existing) {
          existing.grams += ingredient.grams;
          existing.costUsd += ingredientCost(food, ingredient.grams);
        } else {
          totals.set(ingredient.foodId, {
            foodId: ingredient.foodId,
            foodName: food?.name ?? ingredient.foodName,
            grams: ingredient.grams,
            costUsd: ingredientCost(food, ingredient.grams),
          });
        }
      }
    }
  }
  return [...totals.values()]
    .map((item) => ({ ...item, grams: Math.round(item.grams), costUsd: Math.round(item.costUsd * 100) / 100 }))
    .sort((a, b) => b.costUsd - a.costUsd);
}

export function totalPlanCost(plan: DraftPlan, foods: Food[] | Map<string, Food>): number {
  return groceryList(plan, foods).reduce((sum, item) => sum + item.costUsd, 0);
}

export function attachCost(days: DayNutrition[], grocery: GroceryItem[]): NutritionSummary {
  const byDay = new Map<string, number>();
  for (const day of days) {
    byDay.set(day.day, day.costUsd);
  }
  const total = grocery.reduce((sum, item) => sum + item.costUsd, 0);
  const avgCost = days.length ? total / days.length : 0;
  return {
    days,
    avgKcal: days.length ? Math.round(days.reduce((s, d) => s + d.kcal, 0) / days.length) : 0,
    avgProtein: days.length ? Math.round(days.reduce((s, d) => s + d.protein, 0) / days.length) : 0,
    avgCostPerDay: Math.round(avgCost * 100) / 100,
    totalCostUsd: Math.round(total * 100) / 100,
    grocery,
  };
}

export function budgetCritic(plan: DraftPlan, constraints: Constraints, foods: Food[] | Map<string, Food>): CriticReport {
  const grocery = groceryList(plan, foods);
  const total = grocery.reduce((sum, item) => sum + item.costUsd, 0);
  const issues = [];
  const budget = constraints.weeklyBudgetUsd;
  if (total > budget + 0.01) {
    const over = total - budget;
    issues.push({
      code: "over_budget",
      severity: "fail" as const,
      message: `Grocery list is $${over.toFixed(2)} over the $${budget.toFixed(2)} weekly budget.`,
    });
    const priciest = [...grocery].sort((a, b) => b.costUsd - a.costUsd).slice(0, 3);
    for (const item of priciest) {
      issues.push({
        code: "expensive_item",
        severity: "warning" as const,
        foodId: item.foodId,
        message: `${item.foodName} costs $${item.costUsd.toFixed(2)} this week.`,
      });
    }
  }
  if (total > budget * 0.9 && total <= budget) {
    issues.push({
      code: "near_budget",
      severity: "warning" as const,
      message: `Grocery list uses $${total.toFixed(2)} of the $${budget.toFixed(2)} budget.`,
    });
  }
  return {
    critic: "budget",
    pass: !issues.some((issue) => issue.severity === "fail"),
    summary:
      total <= budget
        ? `Estimated grocery cost $${total.toFixed(2)} is within the $${budget.toFixed(2)} budget.`
        : `Estimated grocery cost $${total.toFixed(2)} exceeds the $${budget.toFixed(2)} budget by $${(total - budget).toFixed(2)}.`,
    issues,
  };
}
