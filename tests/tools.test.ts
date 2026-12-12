import { describe, expect, it } from "vitest";
import { FOODS } from "@/lib/data/foods";
import { TEMPLATES } from "@/lib/data/templates";
import type { Constraints, DraftPlan } from "@/lib/types";
import { buildDraft } from "@/lib/agents/offline-chef";
import { checkAllergens, dietViolation, isFoodAllowed } from "@/lib/tools/allergens";
import { nutritionCritic, nutritionSummary } from "@/lib/tools/nutrition";
import { budgetCritic } from "@/lib/tools/prices";
import { computeTrends, estimatedOneRepMax } from "@/lib/tools/progress";

const base: Constraints = {
  calorieTarget: 2000,
  proteinTarget: 120,
  weeklyBudgetUsd: 60,
  allergies: [],
  diet: "omnivore",
  dislikes: [],
};

describe("tools", () => {
  it("builds a complete 7-day plan close to calorie target", () => {
    const plan = buildDraft(base, FOODS, TEMPLATES, 1);
    expect(plan.days).toHaveLength(7);
    for (const day of plan.days) {
      expect(day.meals).toHaveLength(4);
    }
    const summary = nutritionSummary(plan, FOODS, base);
    expect(summary.avgKcal).toBeGreaterThan(1700);
    expect(summary.avgKcal).toBeLessThan(2300);
    expect(summary.totalCostUsd).toBeGreaterThan(0);
    expect(summary.grocery.length).toBeGreaterThan(10);
  });

  it("computes e1RM with the Epley formula", () => {
    expect(estimatedOneRepMax(100, 5)).toBeCloseTo(116.7, 1);
    expect(estimatedOneRepMax(0, 5)).toBe(0);
  });

  it("rejects allergens by food table", () => {
    const plan = buildDraft(base, FOODS, TEMPLATES, 2);
    plan.days[0].meals[3] = {
      slot: "snack",
      name: "Peanut snack",
      ingredients: [{ foodId: "peanut_butter", foodName: "Peanut butter", grams: 30 }],
    };
    const report = checkAllergens(plan, { ...base, allergies: ["peanuts"] }, FOODS);
    expect(report.pass).toBe(false);
    expect(report.issues.some((issue) => issue.code === "allergen")).toBe(true);
  });

  it("enforces vegetarian and vegan diets", () => {
    const chicken = FOODS.find((food) => food.id === "chicken_breast")!;
    const tofu = FOODS.find((food) => food.id === "tofu")!;
    const milk = FOODS.find((food) => food.id === "milk_whole")!;
    expect(dietViolation(chicken, "vegetarian")).not.toBeNull();
    expect(dietViolation(tofu, "vegan")).toBeNull();
    expect(dietViolation(milk, "vegan")).not.toBeNull();
    expect(isFoodAllowed(chicken, { ...base, diet: "vegetarian" })).toBe(false);
  });

  it("passes a plan that is inside the budget and fails an over-budget plan", () => {
    const plan = buildDraft(base, FOODS, TEMPLATES, 3);
    const budgetPlan: DraftPlan = {
      days: plan.days.map((day) => ({
        ...day,
        meals: day.meals.map((meal, index) =>
          index === 2
            ? {
                slot: "dinner",
                name: "Steak dinner",
                ingredients: [
                  { foodId: "beef_steak", foodName: "Beef steak", grams: 400 },
                  { foodId: "salmon", foodName: "Salmon", grams: 400 },
                ],
              }
            : meal,
        ),
      })),
    };
    expect(budgetCritic(plan, base, FOODS).pass).toBe(true);
    expect(budgetCritic(budgetPlan, { ...base, weeklyBudgetUsd: 25 }, FOODS).pass).toBe(false);
  });

  it("flags calories outside the 10% band and low protein", () => {
    const plan = buildDraft(base, FOODS, TEMPLATES, 4);
    const tiny: DraftPlan = {
      days: plan.days.map((day) => ({
        ...day,
        meals: day.meals.map((meal) => ({
          ...meal,
          ingredients: meal.ingredients.map((ingredient) => ({ ...ingredient, grams: ingredient.grams * 0.5 })),
        })),
      })),
    };
    const report = nutritionCritic(tiny, base, FOODS);
    expect(report.pass).toBe(false);
    expect(report.issues.some((issue) => issue.code === "calories_low")).toBe(true);
  });

  it("computes trends and detects a stalled lift", () => {
    const datePlus = (days: number) => { const date = new Date(Date.UTC(2026, 0, 5)); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
    const workouts = Array.from({ length: 8 }).flatMap((_, week) => [
      {
        performedOn: datePlus(week * 7),
        exercise: "Back squat",
        weightKg: 80 + week * 2.5,
        reps: 5,
        sets: 3,
      },
      {
        performedOn: datePlus(week * 7),
        exercise: "Overhead press",
        weightKg: 40,
        reps: 8,
        sets: 3,
      },
    ]);
    const trend = computeTrends(workouts);
    const squat = trend.exercises.find((exercise) => exercise.exercise === "Back squat")!;
    const press = trend.exercises.find((exercise) => exercise.exercise === "Overhead press")!;
    expect(squat.improving).toBe(true);
    expect(press.stalled).toBe(true);
  });
});
