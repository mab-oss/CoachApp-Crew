import { getDb } from "@/lib/db/client";
import { foods as foodsTable, mealTemplates as templatesTable } from "@/lib/db/schema";
import { FOODS } from "@/lib/data/foods";
import { TEMPLATES } from "@/lib/data/templates";
import type { Food, MealTemplate } from "@/lib/types";

export type Pantry = { foods: Food[]; templates: MealTemplate[] };

export async function getPantry(): Promise<Pantry> {
  const db = getDb();
  let foodRows = await db.select().from(foodsTable);
  if (!foodRows.length) {
    await db
      .insert(foodsTable)
      .values(
        FOODS.map((food) => ({
          id: food.id,
          name: food.name,
          category: food.category,
          kcal: food.kcal,
          protein: food.protein,
          carbs: food.carbs,
          fat: food.fat,
          pricePer100g: food.pricePer100g,
          allergens: food.allergens,
          tags: food.tags,
        })),
      )
      .onConflictDoNothing();
    foodRows = await db.select().from(foodsTable);
  }

  let templateRows = await db.select().from(templatesTable);
  if (!templateRows.length) {
    await db
      .insert(templatesTable)
      .values(
        TEMPLATES.map((template) => ({
          id: template.id,
          name: template.name,
          slot: template.slot,
          ingredients: template.ingredients,
          baseKcal: template.baseKcal,
          baseProtein: template.baseProtein,
          tags: template.tags,
        })),
      )
      .onConflictDoNothing();
    templateRows = await db.select().from(templatesTable);
  }

  return {
    foods: foodRows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      kcal: row.kcal,
      protein: row.protein,
      carbs: row.carbs,
      fat: row.fat,
      pricePer100g: row.pricePer100g,
      allergens: row.allergens,
      tags: row.tags,
    })),
    templates: templateRows.map((row) => ({
      id: row.id,
      name: row.name,
      slot: row.slot,
      ingredients: row.ingredients,
      baseKcal: row.baseKcal,
      baseProtein: row.baseProtein,
      tags: row.tags,
    })),
  };
}
