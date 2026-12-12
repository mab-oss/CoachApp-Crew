import type { Constraints, CriticReport, Diet, DraftPlan, Food } from "@/lib/types";
import { ALLERGEN_LABELS } from "@/lib/types";
import { getFoodFrom } from "./prices";

export function dietViolation(food: Food, diet: Diet): string | null {
  const tags = new Set(food.tags);
  switch (diet) {
    case "omnivore":
      return null;
    case "vegetarian":
      if (tags.has("meat") || tags.has("fish") || tags.has("shellfish")) {
        return "not vegetarian";
      }
      return null;
    case "vegan":
      if (!tags.has("vegan")) {
        return "not vegan";
      }
      return null;
    case "pescatarian":
      if (tags.has("meat")) {
        return "not pescatarian";
      }
      return null;
    case "gluten_free":
      return food.allergens.includes("gluten") ? "contains gluten" : null;
    case "dairy_free":
      return food.allergens.includes("dairy") ? "contains dairy" : null;
    default:
      return null;
  }
}

export function isFoodAllowed(food: Food, constraints: Constraints): boolean {
  if (constraints.allergies.some((allergen) => food.allergens.includes(allergen))) {
    return false;
  }
  return dietViolation(food, constraints.diet) === null;
}

export function checkAllergens(
  plan: DraftPlan,
  constraints: Constraints,
  foods: Food[] | Map<string, Food>,
): CriticReport {
  const issues = [] as CriticReport["issues"];
  const dislikes = constraints.dislikes.map((item) => item.trim().toLowerCase()).filter(Boolean);

  for (const day of plan.days) {
    for (const meal of day.meals) {
      if (meal.ingredients.length === 0) {
        issues.push({
          code: "empty_meal",
          severity: "fail",
          day: day.day,
          slot: meal.slot,
          message: `${day.day} ${meal.slot} has no ingredients.`,
        });
        continue;
      }
      for (const ingredient of meal.ingredients) {
        const food = getFoodFrom(foods, ingredient.foodId);
        if (!food) {
          issues.push({
            code: "unknown_food",
            severity: "fail",
            day: day.day,
            slot: meal.slot,
            foodId: ingredient.foodId,
            message: `${ingredient.foodName} is not in the food table, so it cannot be safety-checked.`,
          });
          continue;
        }
        for (const allergen of constraints.allergies) {
          if (food.allergens.includes(allergen)) {
            issues.push({
              code: "allergen",
              severity: "fail",
              day: day.day,
              slot: meal.slot,
              foodId: food.id,
              message: `${food.name} at ${day.day} ${meal.slot} contains ${ALLERGEN_LABELS[allergen]}.`,
            });
          }
        }
        const dietIssue = dietViolation(food, constraints.diet);
        if (dietIssue) {
          issues.push({
            code: "diet",
            severity: "fail",
            day: day.day,
            slot: meal.slot,
            foodId: food.id,
            message: `${food.name} is ${dietIssue} (${constraints.diet.replace("_", "-")} diet).`,
          });
        }
        if (dislikes.some((dislike) => food.name.toLowerCase().includes(dislike) || food.id.includes(dislike))) {
          issues.push({
            code: "dislike",
            severity: "warning",
            day: day.day,
            slot: meal.slot,
            foodId: food.id,
            message: `${food.name} is on the dislike list.`,
          });
        }
      }
    }
  }

  const failures = issues.filter((issue) => issue.severity === "fail");
  return {
    critic: "safety",
    pass: failures.length === 0,
    summary:
      failures.length === 0
        ? `No allergen or diet violations across ${plan.days.length} days.`
        : `${failures.length} safety violation${failures.length === 1 ? "" : "s"} found. Plans with allergen violations are never shown.`,
    issues,
  };
}
