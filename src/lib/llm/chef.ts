import type { ChefAdapter, ChefDraftInput, ChefReviseInput, ChefResponse } from "@/lib/agents/chef";
import type { Constraints, CriticReport, DraftPlan, Food } from "@/lib/types";
import { ALLERGEN_LABELS } from "@/lib/types";
import { isFoodAllowed } from "@/lib/tools/allergens";
import { llmPlanSchema } from "@/lib/validation";
import { generateJson, isLiveAvailable, availableProviders } from "./provider";

const SYSTEM = `You are the Chef agent in CoachApp Crew, a multi-agent meal-planning system.
You draft 7-day meal plans that will be reviewed by independent Nutrition, Safety and Budget critics.
Hard rules:
- Use ONLY foods from the supplied food table, referencing their exact foodId.
- Never use a food that contains one of the user's allergens or violates the user's diet.
- Respect the weekly budget and aim for daily calories within 10% of target and protein at or above target.
- Every day must contain exactly four meals: breakfast, lunch, dinner, snack.
- Prefer inexpensive, simple meals. Use grams of raw/dry ingredients as listed in the table.
- Return valid JSON only. No markdown fences, no commentary.`;

function foodLines(foods: Food[]): string {
  return foods
    .map(
      (food) =>
        `${food.id} | ${food.name} | ${food.kcal} kcal, ${food.protein} g protein, ${food.carbs} g carbs, ${food.fat} g fat per 100 g | allergens: ${food.allergens.length ? food.allergens.map((a) => ALLERGEN_LABELS[a]).join(", ") : "none"} | $${food.pricePer100g.toFixed(4)}/100 g`,
    )
    .join("\n");
}

function constraintsBlock(constraints: Constraints): string {
  return [
    `Calorie target: ${constraints.calorieTarget} kcal/day`,
    `Protein target: ${constraints.proteinTarget} g/day`,
    `Weekly grocery budget: $${constraints.weeklyBudgetUsd.toFixed(2)}`,
    `Diet: ${constraints.diet.replace("_", "-")}`,
    `Allergies: ${constraints.allergies.length ? constraints.allergies.map((a) => ALLERGEN_LABELS[a]).join(", ") : "none"}`,
    `Dislikes: ${constraints.dislikes.length ? constraints.dislikes.join(", ") : "none"}`,
    constraints.notes ? `Extra notes: ${constraints.notes}` : "Extra notes: none",
  ].join("\n");
}

function schemaBlock(): string {
  return `JSON schema:
{"days":[{"day":"Mon","meals":[{"slot":"breakfast","name":"Meal name","ingredients":[{"foodId":"oats","grams":60}]}]}]}
Days must be exactly Mon,Tue,Wed,Thu,Fri,Sat,Sun. Slots must be exactly breakfast,lunch,dinner,snack.`;
}

function allowedFoods(input: ChefDraftInput): Food[] {
  return input.foods.filter((food) => isFoodAllowed(food, input.constraints));
}

function parsePlan(text: string, foods: Food[], constraints: Constraints): DraftPlan {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("LLM returned no JSON object");
  }
  const parsed = llmPlanSchema.parse(JSON.parse(text.slice(start, end + 1)));
  const foodById = new Map(foods.map((food) => [food.id, food]));
  const days = parsed.days.map((day) => {
    const seen = new Set(day.meals.map((meal) => meal.slot));
    if (seen.size !== 4) {
      throw new Error(`${day.day} does not contain the four meal slots`);
    }
    return {
      day: day.day,
      meals: day.meals.map((meal) => ({
        slot: meal.slot,
        name: meal.name,
        ingredients: meal.ingredients.map((ingredient) => {
          const food = foodById.get(ingredient.foodId);
          if (!food) {
            throw new Error(`Unknown foodId ${ingredient.foodId}`);
          }
          if (!isFoodAllowed(food, constraints)) {
            throw new Error(`Chef used a food that violates the constraints: ${ingredient.foodId}`);
          }
          return {
            foodId: food.id,
            foodName: food.name,
            grams: Math.round(ingredient.grams),
          };
        }),
      })),
    };
  });
  return { days };
}

function revisionBlock(currentPlan: DraftPlan, reports: CriticReport[]): string {
  return `Current draft:
${JSON.stringify(currentPlan)}

Critic feedback to fix:
${JSON.stringify(reports)}

Revise ONLY the failing meals (keep passing meals unchanged), then return the complete 7-day plan.`;
}

export function createLiveChef(): ChefAdapter | null {
  if (!isLiveAvailable()) return null;
  const providers = availableProviders();

  return {
    name: `live:${providers.join(",")}`,
    usedOffline: false,
    async draft(input: ChefDraftInput): Promise<ChefResponse> {
      const foods = allowedFoods(input);
      if (!foods.length) {
        throw new Error("No food is allowed by the current constraints");
      }
      const prompt = `Create a 7-day meal plan.

${constraintsBlock(input.constraints)}

Suggested calorie split: breakfast 24%, lunch 31%, dinner 35%, snack 10%.

Food table (per 100 g):
${foodLines(foods)}

${schemaBlock()}

Return ONLY the JSON object.`;
      const response = await generateJson({ system: SYSTEM, prompt, role: "chef", maxTokens: 5000, temperature: 0.2 });
      return {
        provider: response.provider,
        model: response.model,
        usage: response.usage,
        plan: parsePlan(response.text, input.foods, input.constraints),
      };
    },
    async revise(input: ChefReviseInput): Promise<ChefResponse> {
      const foods = allowedFoods(input);
      const prompt = `Revise a 7-day meal plan.

${constraintsBlock(input.constraints)}

Food table (per 100 g):
${foodLines(foods)}

${revisionBlock(input.currentPlan, input.reports)}

${schemaBlock()}

Return ONLY the JSON object.`;
      const response = await generateJson({ system: SYSTEM, prompt, role: "chef", maxTokens: 5000, temperature: 0.2 });
      return {
        plan: parsePlan(response.text, input.foods, input.constraints),
        provider: response.provider,
        model: response.model,
        usage: response.usage,
      };
    },
  };
}
