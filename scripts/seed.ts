import { config } from "dotenv";
import { getDb } from "../src/lib/db/client";
import { foods, mealTemplates } from "../src/lib/db/schema";
import { FOODS } from "../src/lib/data/foods";
import { TEMPLATES } from "../src/lib/data/templates";

config({ path: [".env.local", ".env"] });

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required to seed. Copy .env.example to .env.local and set it.");
  }
  const db = getDb();
  console.log(`Seeding ${FOODS.length} foods and ${TEMPLATES.length} meal templates...`);
  await db.transaction(async (tx) => {
    await tx.delete(mealTemplates);
    await tx.delete(foods);
    await tx.insert(foods).values(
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
    );
    await tx.insert(mealTemplates).values(
      TEMPLATES.map((template) => ({
        id: template.id,
        name: template.name,
        slot: template.slot,
        ingredients: template.ingredients,
        baseKcal: template.baseKcal,
        baseProtein: template.baseProtein,
        tags: template.tags,
      })),
    );
  });
  console.log("Seed complete.");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
